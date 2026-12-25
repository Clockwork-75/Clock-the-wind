"""ItaliaMeteo ICON-2I 2.2 km, natively from MeteoHub's open data → the CTWN file build_package.mjs reads.

Data: "Agenzia ItaliaMeteo in cooperation with Arpae Emilia-Romagna Idro-Meteo-Clima Service", CC BY 4.0, no login
(attribution and licence: https://meteohub.agenziaitaliameteo.it/app/license, checked 25.12.2026).
Layout: nwp/ICON-2I_SURFACE_PRESSURE_LEVELS/<YYYYMMDDHH>/<VAR>/<file>.grib – one file per variable with every hour (0–72 h) of
the whole domain on a regular lat-lon grid. Runs 00 and 12 UTC. The file's name is read from the folder's listing.
The full grid is kept, cropped to the box. Whatever is not as expected ends with an error: build_package.mjs then takes
ICON-2I from Open-Meteo as before.
Usage: icon2i.py S N W E OUT [extra variables, e.g. TOT_PREC,CAPE_ML,LPI]
"""
import sys, re, json, math, os, struct, time, tempfile, urllib.request, urllib.error, concurrent.futures as cf, datetime as dt
import numpy as np, eccodes as ec

S, N, W, E = map(float, sys.argv[1:5])
OUT = sys.argv[5]
EXTRA = [x for x in (sys.argv[6] if len(sys.argv) > 6 else '').split(',') if x]
BASE = os.environ.get('ICON2I_BASE') or 'https://meteohub.agenziaitaliameteo.it/nwp/ICON-2I_SURFACE_PRESSURE_LEVELS/'   # the variable: only for tests
UA = {'User-Agent': 'ClockTheWind-cloud/1.0 (sailing routing; github actions)'}
H = 3600000
WIND = {'U_10M': 'U', 'V_10M': 'V', 'VMAX_10M': 'gust'}                       # all three or nothing
WEATHER = {'TOT_PREC': 'precipAcc', 'CAPE_ML': 'cape', 'LPI': 'lpi', 'PMSL': 'mslp'}   # a missing one is only left out
MIN_LAST = 48                       # a run shorter than this is still being published
END = time.time() + 10 * 60         # MeteoHub too slow: give up in time for the fallback


def log(*a): print(time.strftime('%H:%M:%S'), 'ICON-2I', *a, file=sys.stderr, flush=True)


class Missing(Exception): pass


def openurl(u): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60)


def retry(fn, what):
    last = None
    for k in range(3):
        if time.time() > END: raise Missing(f'{what}: isteklo vrijeme')
        try: return fn()
        except urllib.error.HTTPError as e:
            last = f'HTTP {e.code}'
            if e.code in (403, 404): break
        except Exception as e: last = repr(e)[:160]
        time.sleep(3 * (k + 1))
    raise Missing(f'{what}: {last}')


def links(u):
    def go():
        with openurl(u) as r: return re.findall(r'href="([^"?]+)"', r.read().decode('utf-8', 'replace'))
    return [x.rstrip('/').split('/')[-1] for x in retry(go, u[len(BASE):] or 'popis runova')]


def download(u, path):
    def go():
        n = 0
        with openurl(u) as r, open(path, 'wb') as f:
            size = int(r.headers.get('Content-Length') or 0)
            while True:
                b = r.read(1 << 20)
                if not b: break
                if time.time() > END: raise Missing('isteklo vrijeme')
                f.write(b); n += len(b)
        if size and n != size: raise IOError(f'prekinuto na {n} od {size} bajtova')
        return n
    return retry(go, u[len(BASE):])


def crop(h):
    """grid of the crop + index of rows / columns, from one message"""
    if ec.codes_get(h, 'gridType') != 'regular_ll': raise Missing(f'mreža {ec.codes_get(h, "gridType")}, očekivana regular_ll')
    g = lambda k: ec.codes_get_double(h, k)
    ni, nj = ec.codes_get_long(h, 'Ni'), ec.codes_get_long(h, 'Nj')
    if ec.codes_get_long(h, 'jPointsAreConsecutive') or ec.codes_get_long(h, 'alternativeRowScanning'): raise Missing('nepoznat redoslijed točaka')
    lon = lambda x: x - 360 if x >= 180 else x
    la = np.linspace(g('latitudeOfFirstGridPointInDegrees'), g('latitudeOfLastGridPointInDegrees'), nj)
    lo = np.linspace(lon(g('longitudeOfFirstGridPointInDegrees')), lon(g('longitudeOfLastGridPointInDegrees')), ni)
    # south → north, west → east; one point beyond the box on every side, so the box itself is covered
    def pick(a, lo_, hi_):
        o = np.argsort(a); s = a[o]
        i0 = max(0, np.searchsorted(s, lo_ + 1e-6) - 1); i1 = min(len(s) - 1, np.searchsorted(s, hi_ - 1e-6))
        if i1 - i0 < 2: raise Missing('područje je izvan domene modela')
        return o[i0:i1 + 1], s[i0:i1 + 1]
    J, sla = pick(la, S, N); I, slo = pick(lo, W, E)
    grid = {'la1': round(float(sla[0]), 6), 'la2': round(float(sla[-1]), 6), 'lo1': round(float(slo[0]), 6),
            'di': round(float((slo[-1] - slo[0]) / (len(slo) - 1)), 7), 'dj': round(float((sla[-1] - sla[0]) / (len(sla) - 1)), 7),
            'ni': len(slo), 'nj': len(sla), 'scan': 0x40}
    return grid, (ni, nj), J, I


def ms(h, d, t):
    d, t = ec.codes_get_long(h, d), ec.codes_get_long(h, t)
    return int(dt.datetime(d // 10000, d // 100 % 100, d % 100, t // 100, t % 100, tzinfo=dt.timezone.utc).timestamp() * 1000)


def variable(run, var, tmp):
    """(grid, {valid time: field}, note) of one variable of a run"""
    names = [x for x in links(f'{BASE}{run}/{var}/') if re.search(r'\.gri?b2?$', x)]
    if var in WIND: names = [x for x in names if re.search(r'-10\.gri?b2?$', x)]
    if len(names) != 1: raise Missing(f'{var}: neočekivan sadržaj mape {names[:4]}')
    path = os.path.join(tmp, f'{run}_{var}.grib')
    size = download(f'{BASE}{run}/{var}/{names[0]}', path)
    R = int(dt.datetime.strptime(run, '%Y%m%d%H').replace(tzinfo=dt.timezone.utc).timestamp() * 1000)
    grid = dims = None; out = {}; info = ''
    with open(path, 'rb') as f:
        while True:
            h = ec.codes_grib_new_from_file(f)
            if h is None: break
            try:
                g, d, J, I = crop(h)
                if grid is None:
                    grid, dims = g, d
                    info = ' '.join(str(ec.codes_get(h, k)) for k in ('shortName', 'units', 'typeOfLevel', 'level'))
                    if var in WIND and (ec.codes_get(h, 'units') != 'm s**-1' or ec.codes_get_long(h, 'level') != 10): raise Missing(f'{var}: neočekivano polje ({info})')
                elif g != grid: raise Missing(f'{var}: mreža se mijenja unutar datoteke')
                if ms(h, 'dataDate', 'dataTime') != R: raise Missing(f'{var}: datoteka je iz drugog runa')
                v = ec.codes_get_values(h)
                if ec.codes_get_long(h, 'bitmapPresent'): v[v == ec.codes_get_double(h, 'missingValue')] = np.nan
                # valid time = the end of the interval (gusts: maximum of the hour before)
                out[ms(h, 'validityDate', 'validityTime')] = v.reshape(d[1], d[0])[np.ix_(J, I)].astype('<f4')
            finally: ec.codes_release(h)
    os.unlink(path)
    if not out: raise Missing(f'{var}: prazna datoteka')
    last = (max(out) - R) // H
    log(f'{run} {var}: {size / 1048576:.0f} MB, {len(out)} h do +{last} h, {info}, mreža {dims[0]}×{dims[1]} → {grid["ni"]}×{grid["nj"]}')
    if last < MIN_LAST: raise Missing(f'{var}: run još nije cijeli (+{last} h)')
    return grid, out


def take(run, tmp):
    have = set(links(BASE + run + '/'))
    miss = [v for v in WIND if v not in have]
    if miss: raise Missing(f'nema {", ".join(miss)}')
    names = {**WIND, **{v: WEATHER[v] for v in EXTRA if v in WEATHER}}
    with cf.ThreadPoolExecutor(3) as ex:     # three at a time: gentle to a public service
        jobs = {v: ex.submit(variable, run, v, tmp) for v in names}
        res = {}
        for v, j in jobs.items():
            try: res[v] = j.result()
            except Missing as e:
                if v in WIND: raise
                log(f'{e} – bez te varijable')
    grid, u = res['U_10M']
    hours = sorted(set(u) & set(res['V_10M'][1]))
    if len(hours) < MIN_LAST or any(res[v][0] != grid for v in WIND): raise Missing('u, v i udari nisu na istoj mreži / vremenima')
    fields = []
    for v, (g, f) in res.items():
        if g != grid: log(f'{v}: druga mreža – bez te varijable'); continue
        fields += [(names[v], t, f[t]) for t in hours if t in f]
    return grid, hours, fields


runs = []
try: runs = sorted((x for x in links(BASE) if re.fullmatch(r'20\d{8}', x)), reverse=True)
except Missing as e: sys.exit(f'ICON-2I: {e}')
last = 'nema runova'
for run in runs[:3]:
    R = dt.datetime.strptime(run, '%Y%m%d%H').replace(tzinfo=dt.timezone.utc)
    if time.time() - R.timestamp() > 36 * 3600: last = f'zadnji run {run} je prestar'; break
    try:
        with tempfile.TemporaryDirectory() as tmp: grid, hours, fields = take(run, tmp)
    except Missing as e: last = str(e); log(f'run {run}: {e}'); continue
    ref = int(R.timestamp() * 1000)
    hb = json.dumps({'run': ref, 'grid': grid, 'msgs': [{'name': n, 'valid': t} for n, t, _ in fields]}).encode()
    with open(OUT, 'wb') as f:
        f.write(b'CTWN' + struct.pack('<I', len(hb)) + hb)
        for _, _, a in fields: f.write(a.tobytes())
    km = grid['dj'] * 111.2, grid['di'] * 111.2 * math.cos(math.radians((S + N) / 2))
    log(f'run {R:%Y%m%d %H}z: {len(fields)} polja, {len(hours)} h, mreža {grid["ni"]}×{grid["nj"]} ({km[0]:.1f}×{km[1]:.1f} km)')
    sys.exit(0)
sys.exit(f'ICON-2I: {last}')
