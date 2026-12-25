"""Silent comparison of two ways to pull MOJA towards the measurements: the one in the app today ("danas") and a candidate ("novo").
Nothing here reaches the app. The candidate was fixed on 25 Dec 2026, before the days it is judged on, and must not be tuned meanwhile.

danas: every station within 60 km, weight 1/(d²+25), fading exp(-h/4)
novo:  at a station   – the same stations, weight 1/(d²+3), 0.85·exp(-h/9), so the station's own reading dominates and lasts longer
       open sea       – only stations at sea, fading as today
       coast, islands – only stations on land, 0.4 of today's strength
Each place is judged twice: with its own station, and as if it had none ("bez"). Usage: python3 pravilo.py <folder of the obs branch>
"""
import ast, collections, json, math, os, sys, time
import datetime as dt
import numpy as np
D = sys.argv[1]; SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'collect.py')
KEEP = {'ZG', 'KN', 'H', 'BUOYS', 'COAST', 'INLAND', 'COMPASS', 'REGISTRY', 'STEP', 'STORE', 'U3_10', 'FEEDS', 'BINS', 'VOL', 'VOL_IDS', 'MM', '_mm', 'EXCLUDE_MODELS'}
nodes = [n for n in ast.parse(open(SRC, encoding='utf-8').read()).body
         if (isinstance(n, (ast.Import, ast.ImportFrom)) and 'buoy_read' not in ast.dump(n))
         or (isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in KEEP for t in n.targets))
         or (isinstance(n, ast.AugAssign) and getattr(n.target, 'id', '') in KEEP)
         or (isinstance(n, ast.Expr) and isinstance(n.value, ast.Call) and getattr(getattr(n.value.func, 'value', None), 'id', '') in KEEP)
         or (isinstance(n, ast.FunctionDef) and n.name in {'at', 'measured'})]
ns = {'__name__': 'pravilo', '__file__': SRC}; exec(compile(ast.Module(body=nodes, type_ignores=[]), 'collect', 'exec'), ns)
hist = ns['hist'] = json.load(open(os.path.join(D, 'history.json'))); obs = json.load(open(os.path.join(D, 'obs.json')))
ns['feed_series'] = lambda src, key: hist.get(ns['STORE'][src], {}).get(key, {})
F = os.path.join(D, 'pravilo.json'); out = json.load(open(F)) if os.path.exists(F) else {'od': int(time.time()), 'done': [], 'dani': {}}
H, now, M2, LEADS = 3600, time.time(), obs['moja2'], (1, 2, 3, 4, 6)
loc = {p['id']: (p['lat'], p['lon']) for p in obs['places'] if not p.get('vol') and p.get('zone') != 'planina'}
ZONE = {p['id']: p.get('zone') for p in obs['places']}
packs = sorted((int(k) // 1000, v) for k, v in hist['fc'].items() if v.get('uv') and 'moja' not in v['models'])
def blend(pk, pid, t):
    """MOJA 2.1 before the pull towards the measurements (the same recipe as buildMoja in the app)"""
    k = (t - pk['t0'] // 1000) // H; j = pk['at'].get(pid); z = ZONE.get(pid, 'obala'); su = sv = ss = w = 0.
    if j is None or k < 0: return None
    for m, rows in pk['models'].items():
        f = rows[k][j] if k < len(rows) else None; st = M2['fit'].get(z, {}).get(m) or M2['fit']['*'].get(m)
        if m in ns['EXCLUDE_MODELS'] or not f or not st: continue
        x = math.hypot(*f); wr = 1 / max(1, st[2]) ** M2['pw']; wd = 1 / max(15, M2['dir'].get(m, 35)) ** 2
        if x > .3: su += wd * f[0] / x; sv += wd * f[1] / x
        ss += wr * max(0, st[0] + st[1] * x); w += wr
    g = math.hypot(su, sv); return (su / g * ss / w, sv / g * ss / w) if w and g > 1e-6 else None
def pull(D2, W, R):
    sw = W.sum(1); return (W @ R) / np.maximum(sw, 1e-12)[:, None] * np.minimum(1, sw * 400)[:, None]
for _, pk in packs: pk['at'] = {p: i for i, p in enumerate(pk['places'])}
done, new = set(out['done']), 0
for h0 in range(int(now // H - 80) * H, int(now // H - 6) * H, H):
    if h0 in done or h0 < out['od'] - 80 * H: continue
    pk = next((p for c, p in reversed(packs) if c <= h0), None)
    if not pk: continue
    S = []
    for pid in loc:
        o, b = ns['measured'](pid, h0), blend(pk, pid, h0)
        if o and b: S.append((pid, o[0] - b[0], o[1] - b[1]))
    if len(S) < 8: continue
    done.add(h0); new += 1; ids = [s[0] for s in S]; R = np.array([s[1:] for s in S]); sea = np.array([ZONE.get(p) == 'more' for p in ids])
    la, lo = np.array([loc[p] for p in ids]).T; kx = 111 * np.cos(np.radians(la)); d2 = ((la[:, None] - la) * 111) ** 2 + ((lo[:, None] - lo) * kx[:, None]) ** 2
    near = d2 <= 3600; oth = near & ~np.eye(len(ids), dtype=bool); W = near / (d2 + 25); W0 = oth / (d2 + 25)
    C = {'postaja': (pull(d2, W, R), pull(d2, near / (d2 + 3), R)), 'bez': (pull(d2, W0, R), np.where(sea[:, None], pull(d2, W0 * sea, R), .4 * pull(d2, W0 * ~sea, R)))}
    for L in LEADS:
        t = h0 + L * H; day = dt.datetime.fromtimestamp(t, ns['ZG']).strftime('%Y-%m-%d'); f0, f9 = math.exp(-L / 4), .85 * math.exp(-L / 9)
        for i, pid in enumerate(ids):
            m, b = ns['measured'](pid, t), blend(pk, pid, t)
            if not m or not b: continue
            e = np.array([m[0] - b[0], m[1] - b[1]])
            for how, (a, c) in C.items():
                if how == 'bez' and not oth[i].any(): continue
                er = [math.hypot(*e), math.hypot(*(e - f0 * a[i])), math.hypot(*(e - (f9 if how == 'postaja' else f0) * c[i]))]
                for grp in (('more' if sea[i] else 'kopno'),) + (('jako',) if m[2] >= 15 else ()):   # sums: no pull, today, new, count
                    x = out['dani'].setdefault(day, {}).setdefault(f'{how}|{grp}|{L}', [0, 0, 0, 0])
                    for k in range(3): x[k] = round(x[k] + er[k], 2)
                    x[3] += 1
out['done'] = sorted(h for h in done if h > now - 100 * H); json.dump(out, open(F, 'w'), separators=(',', ':'))
print('pravilo: novih sati', new, '· dana', len(out['dani']))
if '--ispis' in sys.argv:
    od = sys.argv[sys.argv.index('--ispis') + 1]; days = [d for d in sorted(out['dani']) if d >= od]; print('dani', days)
    for g in sorted({k for d in days for k in out['dani'][d]}):
        A = np.array([out['dani'][d].get(g, [0] * 4) for d in days], float); s = A.sum(0); r = np.random.default_rng(0); q = [A[i].sum(0) for i in (r.integers(0, len(days), len(days)) for _ in range(1000))]
        c = np.percentile([(x[2] - x[1]) / max(1, x[3]) for x in q], [5, 95]); print(f'{g:18s} bez ispravka {s[0]/s[3]:.2f} | danas {s[1]/s[3]:.2f} | novo {s[2]/s[3]:.2f} | razlika {(s[2]-s[1])/s[3]:+.2f} [{c[0]:+.2f}, {c[1]:+.2f}] n {int(s[3])}')
