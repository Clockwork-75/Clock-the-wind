"""GeoSphere Austria C-LAEF 1 km (dataset nwp-v2-1h-1km, CC BY 4.0) over the Adriatic → the CTWN file build_package.mjs reads.

The model's domain ends at 43.0° N, so it covers Kvarner, northern and central Dalmatia down to Vis and Jabuka.
The API allows 10 million data points per request: one request per parameter (u, v, gusts at 10 m) keeps each under it.
STRIDE 1 = the full 1 km grid (7.4.2); 2 = every 2nd point (~2 km, 7.4–7.4.1).
Usage: claef.py S N W E STRIDE OUT
"""
import os, sys, json, struct, time, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf, datetime as dt
import numpy as np
import netCDF4

S, N, W, E = map(float, sys.argv[1:5])
STRIDE = int(sys.argv[5])
OUT = sys.argv[6]
API = 'https://dataset.api.hub.geosphere.at/v1/grid/forecast/nwp-v2-1h-1km'
UA = {'User-Agent': 'ClockTheWind-cloud/1.0 (sailing routing; github actions)'}
H = 3600000
DOMAIN_S = 43.0                      # C-LAEF AlpeAdria ends here
S = max(S, DOMAIN_S + 0.003)
if S >= N: sys.exit('C-LAEF: područje je izvan domene modela')
PARAMS = [('10u', 'U'), ('10v', 'V'), ('10fg', 'gust')]


def log(*a): print(time.strftime('%H:%M:%S'), 'C-LAEF', *a, file=sys.stderr, flush=True)


# GeoSphere's server sometimes takes a request and never answers, while the same request a moment later is ready in ~10 s (28 Dec:
# one parameter took 14 minutes, the package went out without C-LAEF). So: no long waits, many tries, the three parameters at once.
END = time.time() + float(os.environ.get('CLAEF_S', 200))   # there is a reserve (build_package.mjs, previous), and the other models are waiting


def fetch(param):
    q = urllib.parse.urlencode({'parameters': param, 'bbox': f'{S},{W},{N},{E}', 'output_format': 'netcdf'})
    last, k = None, 0
    while time.time() < END:
        k += 1
        try:
            with urllib.request.urlopen(urllib.request.Request(f'{API}?{q}', headers=UA), timeout=75) as r:
                b = r.read()
            if b[:4] == b'\x89HDF': return b
            last = b[:200]
        except urllib.error.HTTPError as e:
            last = f'HTTP {e.code} {e.read()[:200]!r}'
            if e.code in (400, 404): break
        except Exception as e:
            last = repr(e)[:200]
        log(f'{param}: {k}. pokušaj nije uspio ({last})')
        time.sleep(min(30, 5 * k))
    raise RuntimeError(f'C-LAEF {param}: {last}')


def run_of(raw):
    d = netCDF4.Dataset('mem', memory=raw); t = str(d.variables['time'].units) + str(d.variables['time'][0]); d.close(); return t


def fetch_all():   # all three from the same run: a new one may appear between two requests
    for _ in range(3):
        with cf.ThreadPoolExecutor(3) as ex: R = list(ex.map(fetch, [p for p, _ in PARAMS]))
        if len({run_of(x) for x in R}) == 1: return R
        log('parametri iz različitih runova – ponovno')
    return R


try: RAW = fetch_all()
except RuntimeError as e: sys.exit(str(e))
ref = None
grid = None
times = None
msgs, arrays = [], []
for (p, name), raw in zip(PARAMS, RAW):
    d = netCDF4.Dataset('mem', memory=raw)
    lat, lon = np.asarray(d.variables['lat'][:], float), np.asarray(d.variables['lon'][:], float)
    tv = d.variables['time']
    valid = [int(x.replace(tzinfo=dt.timezone.utc).timestamp() * 1000) for x in netCDF4.num2date(tv[:], tv.units, only_use_cftime_datetimes=False, only_use_python_datetimes=True)]
    lead = np.asarray(d.variables['leadtime'][:], float) if 'leadtime' in d.variables else None
    r = valid[0] - int(round(lead[0])) * H if lead is not None else valid[0]
    if ref is None: ref = r
    elif r != ref: sys.exit(f'C-LAEF: parametri iz različitih runova ({ref} / {r})')
    v = d.variables[p][:]
    v = np.ma.filled(v.astype(np.float32), np.nan) if np.ma.isMaskedArray(v) else np.asarray(v, np.float32)
    # lat/lon ascending → south first, west first (scan 0x40); keep every STRIDE-th point
    if lat[0] > lat[-1]: lat, v = lat[::-1], v[:, ::-1, :]
    if lon[0] > lon[-1]: lon, v = lon[::-1], v[:, :, ::-1]
    lat, lon, v = lat[::STRIDE], lon[::STRIDE], v[:, ::STRIDE, ::STRIDE]
    g = {'la1': float(lat[0]), 'la2': float(lat[-1]), 'lo1': float(lon[0]), 'di': float(lon[1] - lon[0]), 'dj': float(lat[1] - lat[0]), 'ni': int(len(lon)), 'nj': int(len(lat)), 'scan': 0x40}
    if grid is None: grid, times = g, valid
    elif (g['ni'], g['nj']) != (grid['ni'], grid['nj']) or valid != times: sys.exit('C-LAEF: parametri nisu na istoj mreži / vremenima')
    for k, t in enumerate(valid):
        msgs.append({'name': name, 'valid': t}); arrays.append(np.ascontiguousarray(v[k], dtype='<f4'))
    log(f'{p}: {len(raw) / 1048576:.1f} MB, {len(valid)} h, mreža {g["ni"]}×{g["nj"]}, NaN {float(np.isnan(v).mean()) * 100:.1f} %')
    d.close()

log(f'run {dt.datetime.fromtimestamp(ref / 1000, dt.timezone.utc):%Y%m%d %H}z: {len(msgs)} polja, od {dt.datetime.fromtimestamp(times[0] / 1000, dt.timezone.utc):%d.%m. %H}z do {dt.datetime.fromtimestamp(times[-1] / 1000, dt.timezone.utc):%d.%m. %H}z')
hb = json.dumps({'run': ref, 'grid': grid, 'msgs': msgs}).encode()
with open(OUT, 'wb') as f:
    f.write(b'CTWN' + struct.pack('<I', len(hb)) + hb)
    for a in arrays: f.write(a.tobytes())
