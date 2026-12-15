"""Backtest: MOJA 2.0 (corrections by zone: open sea / islands / coast; direction and strength blended separately)
against the MOJA that was really issued (v1) and every model, on the stored forecasts and measurements.

Training (zone biases, weights) only from verif.json days BEFORE the first stored forecast package, so the test days are
never seen while learning. Usage: python3 moja2_backtest.py <folder with history.json, verif.json, obs.json>
"""
import ast, json, math, sys, os, collections, datetime as dt

D = sys.argv[1]
SRC = os.path.join(os.path.dirname(__file__), 'collect.py')
tree = ast.parse(open(SRC, encoding='utf-8').read())
KEEP = {'ZG', 'KN', 'H', 'BUOYS', 'COAST', 'INLAND', 'COMPASS', 'REGISTRY', 'STEP', 'STORE', 'U3_10', 'FEEDS', 'BINS'}
nodes = []
for n in tree.body:
    if isinstance(n, (ast.Import, ast.ImportFrom)) and 'buoy_read' not in ast.dump(n): nodes.append(n)
    elif isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in KEEP for t in n.targets): nodes.append(n)
    elif isinstance(n, ast.FunctionDef) and n.name in {'at', 'feed_series', 'measured', 'ang', 'frm'}: nodes.append(n)
ns = {'__name__': 'backtest'}
exec(compile(ast.Module(body=nodes, type_ignores=[]), 'collect', 'exec'), ns)
hist = ns['hist'] = json.load(open(os.path.join(D, 'history.json')))
verif = json.load(open(os.path.join(D, 'verif.json')))
obs = json.load(open(os.path.join(D, 'obs.json')))
H = 3600
_mc = {}
def meas(pid, t):
    k = (pid, t)
    if k not in _mc: _mc[k] = ns['measured'](pid, t)
    return _mc[k]
frm, ang = ns['frm'], ns['ang']

OPEN = {'b:Blitvenica', 'b:Kvarner', 'b:Molunat', 'b:Palagruza', 'b:Viski_kanal', 's:Porer - svjetionik', 's:Sv. Ivan na pučini - svjetionik'}
ISL = {'i:14', 'i:5', 'i:7', 'i:8', 'm:LDSB', 's:Hvar', 's:Komiža', 's:Lastovo', 's:Mali Lošinj', 's:Mali Lošinj - Ćunski', 's:Malinska', 's:Rab', 's:Rijeka-aerodrom'}
SKIP = {'a:zavizan'}
zone = lambda p: 'more' if p in OPEN else 'otoci' if p in ISL else 'obala'
lbin = lambda L: '0-12' if L < 12 else '12-24' if L < 24 else '24-48' if L < 48 else '48-72'

fc = hist['fc']
pk = sorted((k for k, v in fc.items() if 'moja' not in v['models']), key=int)
mk = sorted((k for k, v in fc.items() if 'moja' in v['models']), key=int)
split = dt.datetime.fromtimestamp(int(pk[0]) / 1000, ns['ZG']).strftime('%Y-%m-%d')

# ---- training: zone × model × lead bin → bias (kn) and vector error, only days before the test ----
tr = collections.defaultdict(lambda: [0.0, 0.0, 0])
for day, places in verif.items():
    if day >= split: continue
    for pid, leads in places.items():
        if pid in SKIP: continue
        z = zone(pid)
        for b, ms in leads.items():
            for m, (a, s, n) in ms.items():
                for key in ((z, m, b), (z, m, '*'), ('*', m, b)):
                    x = tr[key]; x[0] += a; x[1] += s; x[2] += n
def stat(z, m, b):
    for key in ((z, m, b), (z, m, '*'), ('*', m, b)):
        x = tr.get(key)
        if x and x[2] >= 150: return x[0] / x[2], x[1] / x[2]
    return None
# direction skill: the 30-day score (direction is not split by day in verif – the only figure seen beyond the split)
DIR = {r['id']: r['dir'] for r in obs['skill'].get('30d', []) if r.get('dir')}

def moja2(P, k, j, pid, L, nudge=None):
    z, b = zone(pid), lbin(L)
    su = sv = ws = ss = 0.0
    for m, rows in P['models'].items():
        if m == 'moja': continue
        f = rows[k][j] if k < len(rows) else None
        st = stat(z, m, b)
        if not f or not st: continue
        err, bias = st
        fs = math.hypot(*f)
        wd = 1 / max(15, DIR.get(m, 35)) ** 2          # direction: who gets the direction right
        w = 1 / max(1.0, err) ** 2                       # strength: who gets the wind right in this zone and lead
        if fs > 0.3: su += wd * f[0] / fs; sv += wd * f[1] / fs
        ss += w * max(0.0, fs - bias); ws += w
    if not ws: return None
    mag = math.hypot(su, sv); sp = ss / ws
    u, v = (su / mag * sp, sv / mag * sp) if mag > 1e-6 else (0.0, 0.0)
    if nudge:
        du, dv = nudge
        f_ = math.exp(-L / 4)
        u += du * f_; v += dv * f_
    return (u, v)

score = collections.defaultdict(lambda: [0.0, 0.0, 0])   # (method, zone, bin) → Σ vector error, Σ speed error, n
def add(method, pid, L, f, m):
    z, b = zone(pid), lbin(L)
    e = math.hypot(f[0] - m[0], f[1] - m[1]); s = math.hypot(*f) - m[2]
    for key in ((method, z, b), (method, z, '*'), (method, '*', '*'), (method, '*', b)):
        x = score[key]; x[0] += e; x[1] += s; x[2] += 1

def places_ll():
    return {p['id']: (p['lat'], p['lon']) for p in obs['places']}
LL = places_ll()

last_meas = max(int(t) for s in hist.get('amp', {}).values() for t in s) if hist.get('amp') else 0
for c in pk:
    P = fc[c]; ce = int(c) / 1000; t0 = P['t0'] // 1000; ids = P['places']; nK = len(next(iter(P['models'].values())))
    # MOJA 2.0 with nudging: the measured − MOJA 2.0 difference at the issue hour, spread to 60 km (as v1 does)
    th = int(ce // H * H); res = []
    for j, pid in enumerate(ids):
        if pid in SKIP: continue
        m = meas(pid, th); kk = int((th - t0) // H)
        if not m or kk < 0 or kk >= nK: continue
        b0 = moja2(P, kk, j, pid, 0)
        if b0 and pid in LL: res.append((*LL[pid], m[0] - b0[0], m[1] - b0[1]))
    for k in range(nK):
        t = t0 + k * H; L = (t - ce) / H
        if L <= 0 or L > 72: continue
        for j, pid in enumerate(ids):
            if pid in SKIP: continue
            m = meas(pid, t)
            if not m: continue
            for mid, rows in P['models'].items():
                f = rows[k][j]
                if f: add(mid, pid, L, f, m)
            f2 = moja2(P, k, j, pid, L)
            if f2: add('MOJA 2.0', pid, L, f2, m)
            nd = None
            if res and pid in LL:
                la, lo = LL[pid]; sw = su = sv = 0.0
                for (rla, rlo, ru, rv) in res:
                    dk = math.hypot((rla - la) * 111, (rlo - lo) * 111 * math.cos(math.radians(la)))
                    if dk > 60: continue
                    w = 1 / (dk * dk + 25); sw += w; su += w * ru; sv += w * rv
                if sw: wl = min(1, sw * 400); nd = (su / sw * wl, sv / sw * wl)
            f3 = moja2(P, k, j, pid, L, nd)
            if f3: add('MOJA 2.0 + mjerenja', pid, L, f3, m)
for c in mk:   # the MOJA really issued (v1)
    P = fc[c]; ce = int(c) / 1000; t0 = P['t0'] // 1000; ids = P['places']; rows = P['models']['moja']
    for k in range(len(rows)):
        t = t0 + k * H; L = (t - ce) / H
        if L <= 0 or L > 72: continue
        for j, pid in enumerate(ids):
            if pid in SKIP: continue
            f = rows[k][j]; m = meas(pid, t) if f else None
            if f and m: add('MOJA (sada)', pid, L, f, m)

NAME = {'dir_aladin': 'ALADIN-HR', 'dir_claef': 'C-LAEF', 'italia_meteo_arpae_icon_2i': 'ICON-2I', 'dir_icon_d2': 'ICON-D2', 'dir_icon_eu': 'ICON-EU',
        'dir_arpege': 'ARPEGE', 'dir_ecmwf': 'ECMWF', 'dir_gfs': 'GFS'}
print(f'učenje: verif do {split} (bez testnih dana) · test: {len(pk)} paketa modela + {len(mk)} izdanja MOJA, '
      f'{dt.datetime.fromtimestamp(int(pk[0]) / 1000, ns["ZG"]):%d.%m. %H:%M} → {dt.datetime.fromtimestamp(int(pk[-1]) / 1000, ns["ZG"]):%d.%m. %H:%M}')
for z, label in (('*', 'SVE'), ('more', 'OTVORENO MORE'), ('otoci', 'OTOCI'), ('obala', 'OBALA')):
    rows = sorted(((meth, x[0] / x[2], x[1] / x[2], x[2]) for (meth, zz, b), x in score.items() if zz == z and b == '*' and x[2] >= 30), key=lambda r: r[1])
    print(f'\n{label}')
    for meth, e, s, n in rows: print(f'  {NAME.get(meth, meth):22s} greška {e:5.2f} kn  pomak {s:+5.2f} kn  n={n}')
print('\nPO DOSEGU (sve):')
for b in ('0-12', '12-24', '24-48', '48-72'):
    rows = sorted(((meth, x[0] / x[2], x[2]) for (meth, zz, bb), x in score.items() if zz == '*' and bb == b and x[2] >= 30), key=lambda r: r[1])[:6]
    print(f'  {b:6s}', ' · '.join(f'{NAME.get(m, m)} {e:.2f}' for m, e, n in rows))

# ======== part 2: strength correction that depends on the wind (regression), learned by leaving each test day out ========
pairs = []   # (valid day, zone, lead, pid, {model: (u, v)}, measured)
for c in pk:
    P = fc[c]; ce = int(c) / 1000; t0 = P['t0'] // 1000; ids = P['places']; nK = len(next(iter(P['models'].values())))
    for k in range(nK):
        t = t0 + k * H; L = (t - ce) / H
        if L <= 0 or L > 72: continue
        day = dt.datetime.fromtimestamp(t, ns['ZG']).strftime('%Y-%m-%d')
        for j, pid in enumerate(ids):
            if pid in SKIP: continue
            m = meas(pid, t)
            if not m: continue
            fs = {mid: tuple(rows[k][j]) for mid, rows in P['models'].items() if rows[k][j]}
            if fs: pairs.append((day, zone(pid), L, pid, fs, m))
days = sorted({p[0] for p in pairs})
def fit(train):
    """per zone × model: measured speed = a + b · forecast speed (least squares, b in 0.5…1.8), plus vector error for weights"""
    acc = collections.defaultdict(lambda: [0.0] * 6)   # n, Σx, Σy, Σxx, Σxy, Σ vector error
    for day, z, L, pid, fs, m in train:
        for mid, f in fs.items():
            x = math.hypot(*f); y = m[2]
            for key in ((z, mid), ('*', mid)):
                s = acc[key]; s[0] += 1; s[1] += x; s[2] += y; s[3] += x * x; s[4] += x * y; s[5] += math.hypot(f[0] - m[0], f[1] - m[1])
    out = {}
    for key, (n, sx, sy, sxx, sxy, se) in acc.items():
        if n < 60: continue
        den = n * sxx - sx * sx
        b = (n * sxy - sx * sy) / den if den > 1e-6 else 1.0
        b = max(0.5, min(1.8, b)); a = (sy - b * sx) / n
        out[key] = (a, b, se / n)
    return out
def predict(model, z, fs, L, use_reg=True, dir_mode='skill', pw=2):
    su = sv = ss = ws = 0.0
    for mid, f in fs.items():
        st = model.get((z, mid)) or model.get(('*', mid))
        if not st: continue
        a, b, err = st
        x = math.hypot(*f)
        y = max(0.0, a + b * x) if use_reg else x
        w = 1 / max(1.0, err) ** pw
        wd = (1 / max(15, DIR.get(mid, 35)) ** 2) if dir_mode == 'skill' else w
        if x > 0.3: su += wd * f[0] / x; sv += wd * f[1] / x
        ss += w * y; ws += w
    if not ws: return None
    mag = math.hypot(su, sv); sp = ss / ws
    return (su / mag * sp, sv / mag * sp) if mag > 1e-6 else (0.0, 0.0)
cv = collections.defaultdict(lambda: [0.0, 0.0, 0])
for d in days:
    model = fit([p for p in pairs if p[0] != d])
    for day, z, L, pid, fs, m in (p for p in pairs if p[0] == d):
        for name, kw in (('MOJA 2.1 (ovisno o jačini)', {}), ('MOJA 2.1 bez ispravka jačine', {'use_reg': False}), ('MOJA 2.1 smjer po zoni', {'dir_mode': 'zone'}), ('MOJA 2.1 težine ^6', {'pw': 6, 'dir_mode': 'zone'}), ('MOJA 2.1 težine ^10', {'pw': 10, 'dir_mode': 'zone'})):
            f = predict(model, z, fs, L, **kw)
            if not f: continue
            e = math.hypot(f[0] - m[0], f[1] - m[1]); s = math.hypot(*f) - m[2]
            for key in ((name, z), (name, '*')):
                x = cv[key]; x[0] += e; x[1] += s; x[2] += 1
        for mid, f in fs.items():
            e = math.hypot(f[0] - m[0], f[1] - m[1]); s = math.hypot(*f) - m[2]
            for key in ((mid, z), (mid, '*')):
                x = cv[key]; x[0] += e; x[1] += s; x[2] += 1
print(f'\n==== DIO 2: ispravak ovisan o jačini, učenje bez dana koji se testira ({len(days)} dana: {days[0]} … {days[-1]}, {len(pairs)} parova) ====')
for z, label in (('*', 'SVE'), ('more', 'OTVORENO MORE'), ('otoci', 'OTOCI'), ('obala', 'OBALA')):
    rows = sorted(((m, x[0] / x[2], x[1] / x[2], x[2]) for (m, zz), x in cv.items() if zz == z and x[2] >= 30), key=lambda r: r[1])
    print(f'\n{label}')
    for m, e, s, n in rows: print(f'  {NAME.get(m, m):30s} greška {e:5.2f} kn  pomak {s:+5.2f} kn  n={n}')
