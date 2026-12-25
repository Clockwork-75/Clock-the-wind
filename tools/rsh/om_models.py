# Clock the RSH – one weather model for the Sydney–Hobart waters from Open-Meteo's open data on S3 (CC BY 4.0): native
# resolution, only the needed blocks of every hourly .om file are read. Written for build_package.mjs in the same 'CTWN'
# format as tools/cloud/icon_native.py (south row first).   om_models.py <model> <t0 ms> <t1 ms> <s> <n> <w> <e> <out>
import sys, json, struct, time, urllib.request, datetime as dt, bz2
import numpy as np
from omfiles import OmFileReader as R
from concurrent.futures import ThreadPoolExecutor
M = sys.argv[1]; t0, t1 = int(sys.argv[2]) / 1000, int(sys.argv[3]) / 1000; S, N, W, E = map(float, sys.argv[4:8]); OUT = sys.argv[8]
B = 'https://openmeteo.s3.amazonaws.com/data_spatial/'; T0 = time.time()
log = lambda *a: print(M, f'{time.time() - T0:.0f}s', *a, file=sys.stderr, flush=True)
class Http:
    """The little of fsspec that omfiles needs, over pooled HTTPS. The names and offsets of the variables stand at the end of
    the file: that tail is fetched once, otherwise the search for one variable costs a request for every other one. The
    values are asked for chunk by chunk (ECMWF: 500 × 700 bytes side by side), so every miss reads a whole block ahead."""
    TAIL = 131072; AHEAD = 262144
    def __init__(self, base='https://openmeteo.s3.amazonaws.com/', pool=None):
        import urllib3
        self.b = base; self.p = pool or urllib3.PoolManager(num_pools=2, maxsize=80, block=True, timeout=urllib3.Timeout(connect=10, read=30), retries=urllib3.Retry(5, backoff_factor=.3, status_forcelist=(429, 500, 502, 503)))
        self.n = 0; self.bytes = 0; self.tail = {}; self.blk = {}
    def _get(self, path, rng):
        q = self.p.request('GET', self.b + path.removeprefix('openmeteo/'), headers={'Range': 'bytes=' + rng}); self.n += 1; self.bytes += len(q.data)
        if q.status != 206: raise IOError(f'{q.status} {path} {rng}')
        return q
    def _tail(self, path):
        t = self.tail.get(path)
        if t is None:
            q = self._get(path, f'-{self.TAIL}'); size = int(q.headers['Content-Range'].split('/')[1]); t = self.tail[path] = (size, size - len(q.data), q.data)
        return t
    def drop(self, path): self.tail.pop(path, None); self.blk.pop(path, None)
    def size(self, path): return self._tail(path)[0]
    def info(self, path, **k): return {'name': path, 'size': self.size(path), 'type': 'file'}
    def cat_file(self, path, start=None, end=None, **k):
        size, a, buf = self._tail(path); start = start or 0; end = size if end is None else end
        if start >= a: return buf[start - a:end - a]
        bl = self.blk.setdefault(path, [])
        for b, d in bl:
            if b <= start and end <= b + len(d): return d[start - b:end - b]
        d = self._get(path, f'{start}-{min(size, max(end, start + self.AHEAD)) - 1}').data; bl.append((start, d)); return d[:end - start]
fs = Http()
IDX = {}   # where a variable stood in the previous file: the order hardly ever changes
def child(r, src, k):
    i = IDX.get((src, k))
    if i is not None and i < r.num_children:
        c = r.get_child_by_index(i)
        if c.name == k: return c
    for i in range(r.num_children):
        c = r.get_child_by_index(i)
        if c.name == k: IDX[src, k] = i; return c
    raise ValueError(k)
UV = {'wind_u_component_10m': 'U', 'wind_v_component_10m': 'V'}; SD = {'wind_speed_10m': 'ws', 'wind_direction_10m': 'wd'}
G, P, C, PR = {'wind_gusts_10m': 'gust'}, {'pressure_msl': 'mslp'}, {'cape': 'cape'}, {'precipitation': 'precip'}
TH = {'temperature_2m': 't2', 'relative_humidity_2m': 'rh'}
# model: list of (source, grid, variables)
def reg(la0, lo0, dla, dlo): return ('reg', la0, lo0, dla, dlo)
CFG = {
 'ecmwf': [('ecmwf_ifs', ('o1280',), {**UV, **G, **P, **C, **PR, 'temperature_2m': 't2', 'dew_point_2m': 'td2'})],
 'ukmo': [('ukmo_global_deterministic_10km', reg(-90, -180, 180 / 1920, 360 / 2560), {**SD, **G, **P, **PR, **TH})],
 'icon': [('dwd_icon_global_native', ('icon',), {**UV, **G, **P, **C, **PR})],
 'gfs': [('ncep_gfs013', reg(-89.912125, -180, 2 * 89.912125 / 1535, 360 / 3072), {**UV, **PR}), ('ncep_gfs025', reg(-90, -180, .25, .25), {**G, **P, **C})],
 'gem': [('cmc_gem_gdps_15km', None, {**UV, **SD, **G, **P, **PR})],
 'arpege': [('meteofrance_arpege_world025', reg(-90, -180, .25, .25), {**UV, **SD, **G, **P, **PR})],
 'aifs': [('ecmwf_aifs025_single', reg(-90, -180, .25, .25), {**UV, **P, **PR})],
 'waves': [('meteofrance_wave', reg(-79.958336, -179.95833, 1 / 12, 1 / 12), {'wave_height': 'wave', 'wave_direction': 'waveDir', 'wave_period': 'wavePer'})],
 'currents': [('meteofrance_currents', reg(-79.958336, -179.95833, 1 / 12, 1 / 12), {'ocean_u_current': 'cu', 'ocean_v_current': 'cv'})],
}
def iso(s): return dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
def retry(f, *a):
    for k in range(4):
        try: return f(*a)
        except Exception as e: err = e; time.sleep(1.5 * (k + 1))
    raise err
def latest(m): return json.load(urllib.request.urlopen(B + m + '/latest.json', timeout=30))
def url(m, rt, vt): return f"openmeteo/data_spatial/{m}/{rt[:10].replace('-', '/')}/{rt[11:13]}{rt[14:16]}Z/{vt[:13]}{vt[14:16]}.om"
# target grids of the irregular models: 0.1° (IFS 9 km), 0.125° (ICON 13 km)
def target(d):
    la = np.arange(round(S / d) * d, N + 1e-6, d); lo = np.arange(round(W / d) * d, E + 1e-6, d); return la, lo
def plan(g, shape):
    """→ (slices to read, function raw → 2-D south-first array, lats, lons)"""
    if g[0] == 'reg':
        _, a0, o0, da, do = g; i0, i1 = int(np.floor((S - a0) / da)), int(np.ceil((N - a0) / da)) + 1; k0, k1 = int(np.floor((W - o0) / do)), int(np.ceil((E - o0) / do)) + 1
        return (slice(i0, i1), slice(k0, k1)), (lambda a: a), a0 + da * np.arange(i0, i1), o0 + do * np.arange(k0, k1)
    from scipy.spatial import Delaunay
    if g[0] == 'o1280':   # octahedral reduced Gaussian grid: 2560 rows from the north, 4·i+16 points in row i, longitudes from 0°
        rows = 2560; n = np.r_[20 + 4 * np.arange(1280), (20 + 4 * np.arange(1280))[::-1]]; off = np.r_[0, np.cumsum(n)]
        glat = np.degrees(np.arcsin(np.polynomial.legendre.leggauss(rows)[0]))[::-1]
        r = np.where((glat >= S - .2) & (glat <= N + .2))[0]; a, b = off[r[0]], off[r[-1] + 1]
        lat = np.repeat(glat[r], n[r]); lon = np.concatenate([np.arange(k) * 360 / k for k in n[r]]); d = 0.1
    else:                 # ICON's triangular grid: centres of the cells from DWD (CLAT / CLON)
        import eccodes
        def co(v):
            base = 'https://opendata.dwd.de/weather/nwp/'
            import re
            for d_ in (f'v1/m/icon/p/{v}/r/', f'v1/m/icon-global/p/{v}/r/'):
                try:
                    runs = sorted(re.findall(r'href="([^"?./][^"]*)/"', urllib.request.urlopen(base + d_, timeout=60).read().decode()))
                    u = base + d_ + runs[-1] + '/s/'; f = re.findall(r'href="([^"?./][^"]*)"', urllib.request.urlopen(u, timeout=60).read().decode())[0]
                    x = urllib.request.urlopen(u + f, timeout=120).read(); break
                except Exception as e: log(d_, repr(e)[:120])
            else:
                u = f'{base}icon/grib/00/{v.lower()}/'; f = re.findall(r'href="([^"?./][^"]*\.bz2)"', urllib.request.urlopen(u, timeout=60).read().decode())[0]
                x = bz2.decompress(urllib.request.urlopen(u + f, timeout=120).read())
            h = eccodes.codes_new_from_message(x); a = eccodes.codes_get_values(h); eccodes.codes_release(h)
            return a if np.nanmax(np.abs(a)) > 7 else np.degrees(a)
        lat, lon = co('CLAT'), co('CLON'); lon = np.where(lon < 0, lon + 360, lon)
        if len(lat) != shape[-1]: raise SystemExit(f'ICON: {len(lat)} ćelija, očekivano {shape[-1]}')
        s = np.where((lat >= S - .3) & (lat <= N + .3) & (lon >= W - .3) & (lon <= E + .3))[0]; a, b = s.min(), s.max() + 1; lat, lon = lat[a:b], lon[a:b]; d = 0.125
    keep = np.where((lon >= W - .3) & (lon <= E + .3) & (lat >= S - .3) & (lat <= N + .3))[0]
    la, lo = target(d); q = np.array([(y, x) for y in la for x in lo]); tri = Delaunay(np.c_[lat[keep], lon[keep]]); f = tri.find_simplex(q)
    X = tri.transform[f, :2]; Y = q - tri.transform[f, 2]; w = np.einsum('ijk,ik->ij', X, Y); w = np.c_[w, 1 - w.sum(1)]; v = tri.simplices[f]; bad = f < 0
    def toreg(x):
        x = np.asarray(x).ravel()[keep]; o = (x[v] * w).sum(1); o[bad] = np.nan; return o.reshape(len(la), len(lo))
    log(f'{len(keep)} točaka modela (raspon {a}–{b}) → mreža {len(la)}×{len(lo)}')
    return (0, slice(int(a), int(b))), toreg, la, lo
grid = None; msgs, arrs, run = [], [], None
for src, g, want in CFG[M]:
    j = retry(latest, src); rt = j['reference_time']; run = run or int(iso(rt) * 1000)
    have = {k: v for k, v in want.items() if k in j['variables']}
    if 'wind_u_component_10m' in have: have = {k: v for k, v in have.items() if v not in ('ws', 'wd')}
    vts = [v for v in j['valid_times'] if t0 - 3600 <= iso(v) <= t1]; allt = [iso(v) for v in j['valid_times']]
    log(src, 'run', rt, len(vts), 'sati,', list(have.values()))
    if M in ('currents',): vts = [v for v in vts if int(v[11:13]) % 3 == 0]
    if g is None: g = reg(-90, -180, .15, .15)
    r0 = retry(lambda: R.from_fsspec(fs, url(src, rt, vts[0]))); shp = child(r0, src, next(iter(have))).shape
    if M == 'gem': log('oblik', shp); g = reg(-90, -180, 180 / (shp[0] - 1), 360 / shp[1])
    sl, conv, la, lo = plan(g, shp)
    if grid is None:
        grid = {'la1': float(la[0]), 'la2': float(la[-1]), 'lo1': float(lo[0]), 'di': float(lo[1] - lo[0]), 'dj': float(la[1] - la[0]), 'ni': len(lo), 'nj': len(la), 'scan': 0x40}; GLA, GLO = la, lo; same = True
    else:
        same = False; yy = np.clip((GLA - la[0]) / (la[1] - la[0]), 0, len(la) - 1.001); xx = np.clip((GLO - lo[0]) / (lo[1] - lo[0]), 0, len(lo) - 1.001); yi, xi = yy.astype(int), xx.astype(int); fy, fx = (yy - yi)[:, None], (xx - xi)[None]
    def one(vt):
        u = url(src, rt, vt); r = R.from_fsspec(fs, u); o = {}
        for k, name in have.items():
            try: a = np.asarray(child(r, src, k)[sl], 'f4')
            except ValueError: continue   # not in every step (gusts, rain at the start of a run)
            a = conv(a)
            if not same: a = a[yi][:, xi] * (1 - fy) * (1 - fx) + a[yi + 1][:, xi] * fy * (1 - fx) + a[yi][:, xi + 1] * (1 - fy) * fx + a[yi + 1][:, xi + 1] * fy * fx
            o[name] = a
        fs.drop(u); return vt, o
    with ThreadPoolExecutor(48) as ex: res = list(ex.map(lambda v: retry(one, v), vts))
    log(f'pročitano: {fs.n} zahtjeva, {fs.bytes / 1e6:.1f} MB')
    for vt, o in res:
        t = iso(vt); prev = [x for x in allt if x < t]; dh = (t - prev[-1]) / 3600 if prev else 1
        if 'ws' in o and 'wd' in o: a = np.radians(o.pop('wd')); s = o.pop('ws'); o['U'], o['V'] = -s * np.sin(a), -s * np.cos(a)
        if 'mslp' in o: o['mslp'] = o['mslp'] * 100
        for k in ('t2', 'td2'):
            if k in o: o[k] = o[k] + 273.15
        if 'precip' in o: o['precip'] = np.maximum(0, o['precip']) / max(1, dh)     # mm in the step → mm/h
        for k, a in o.items(): msgs.append({'name': k, 'valid': int(t * 1000)}); arrs.append(np.ascontiguousarray(a, '<f4'))
if not arrs: sys.exit(M + ': nema polja')
hb = json.dumps({'run': run, 'grid': grid, 'msgs': msgs}).encode()
with open(OUT, 'wb') as f:
    f.write(b'CTWN' + struct.pack('<I', len(hb)) + hb)
    for a in arrs: f.write(a.tobytes())
i = next((k for k, m in enumerate(msgs) if m['name'] in ('U', 'wave', 'cu')), 0); a = arrs[i]
log(f"gotovo: {len(msgs)} polja, mreža {grid['nj']}×{grid['ni']} korak {grid['dj']:.3f}°, prvo polje {msgs[i]['name']} {np.nanmin(a):.1f}…{np.nanmax(a):.1f}, NaN {np.isnan(a).mean():.2f}")
