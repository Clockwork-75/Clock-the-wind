# DWD ICON-EU / ICON-D2 from DWD open data (layout since December 2026: weather/nwp/v1/m/<model>/p/<VAR>/r/<run>/s/PT<h>H00M.grib2).
# The files are on ICON's native triangular grid (GRIB2 grid 3.101, CCSDS packing), no longer on a regular lat-lon grid.
# This reads them with eccodes, takes the cells' centres (CLAT / CLON) and puts the values on a regular lat-lon grid over
# the Adriatic (inverse distance of the 3 nearest cells; nothing outside the model's own area), then writes them for
# build_package.mjs:  'CTWN' · u32 header length · JSON header · float32 arrays (little endian, south row first).
#   python3 icon_native.py eu|d2 <t0 ms> <t1 ms> <s> <n> <w> <e> <out>
import sys, re, json, struct, math, urllib.request, urllib.parse, urllib.error, concurrent.futures as cf
from datetime import datetime, timezone
import numpy as np, eccodes
from scipy.spatial import cKDTree

kind, t0, t1 = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
S, N, W, E = map(float, sys.argv[4:8]); OUT = sys.argv[8]
BASE = f'https://opendata.dwd.de/weather/nwp/v1/m/icon-{kind}/p/'
MAX = 120 if kind == 'eu' else 48
STEP = 0.0625 if kind == 'eu' else 0.02          # the old regular grids: ICON-EU 0.0625°, ICON-D2 0.02°
SPACING = 0.065 if kind == 'eu' else 0.022      # about the cells' size (°)
VARS = {'U_10M': 'U', 'V_10M': 'V', 'VMAX_10M': 'gust', 'PMSL': 'mslp'}
if kind == 'eu': VARS.update({'TOT_PREC': 'precipAcc', 'CAPE_ML': 'cape'})
H = 3600000
def log(*a): print(f'ICON-{kind.upper()}', *a, file=sys.stderr, flush=True)

def get(u, tries=3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'clock-the-wind'}), timeout=90) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
        except Exception: pass
    return None
def ls(u):
    b = get(u); return [] if not b else [m.rstrip('/') for m in re.findall(r'href="([^"?]+)"', b.decode('latin1')) if m != '../']
def head(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, method='HEAD', headers={'User-Agent': 'clock-the-wind'}), timeout=30) as r: return r.status == 200
    except Exception: return False
def fname(h): return f'PT{h:03d}H00M.grib2'
def rms(run): return int(datetime.strptime(urllib.parse.unquote(run), '%Y-%m-%dT%H:%M').replace(tzinfo=timezone.utc).timestamp() * 1000)

# the newest run that is published to its end (ICON-EU: only 00/06/12/18 UTC go to 120 h)
runs = sorted(ls(BASE + 'U_10M/r/'), reverse=True)
run = None
for r in runs[:8]:
    if kind == 'eu' and int(urllib.parse.unquote(r)[11:13]) % 6: continue
    if head(f'{BASE}U_10M/r/{r}/s/{fname(MAX)}'): run = r; break
    log('run', urllib.parse.unquote(r), 'još nije cijeli')
if not run: sys.exit(f'ICON-{kind.upper()}: nijedan cijeli run (runovi: {runs[:4]})')
R = rms(run)
steps = [h for h in range(0, MAX + 1) if (kind != 'eu' or h <= 78 or h % 3 == 0) and t0 <= R + h * H <= t1]

def decode(b):
    h = eccodes.codes_new_from_message(b)
    try:
        v = eccodes.codes_get_values(h).astype(np.float64)
        if eccodes.codes_get_long(h, 'bitmapPresent'): v[v == eccodes.codes_get_double(h, 'missingValue')] = np.nan   # cells without data (the model's edge)
        return v
    finally: eccodes.codes_release(h)
# the cells' centres: time-invariant fields of the same run (else the newest available)
def coord(v):
    for r in [run] + sorted(ls(BASE + v + '/r/'), reverse=True)[:3]:
        fs = ls(f'{BASE}{v}/r/{r}/s/')
        if fs:
            b = get(f'{BASE}{v}/r/{r}/s/{fs[0]}')
            if b: return decode(b)
    sys.exit(f'ICON-{kind.upper()}: nema {v}')
lat, lon = coord('CLAT'), coord('CLON')
if np.nanmax(np.abs(lat)) <= math.pi / 2 + 0.01: lat, lon = np.degrees(lat), np.degrees(lon)   # radians → degrees
lon = np.where(lon > 180, lon - 360, lon)
m = 0.3
sel = np.where((lat >= S - m) & (lat <= N + m) & (lon >= W - m) & (lon <= E + m))[0]
if not len(sel): sys.exit(f'ICON-{kind.upper()}: model ne pokriva Jadran')
# the regular grid: the bounding box, cut to the model's own area (ICON-D2 ends at about 43.2° N)
s2, n2 = max(S, lat[sel].min()), min(N, lat[sel].max()); w2, e2 = max(W, lon[sel].min()), min(E, lon[sel].max())
la0 = math.floor(s2 / STEP) * STEP; lo0 = math.floor(w2 / STEP) * STEP
nj = int(round((math.ceil(n2 / STEP) * STEP - la0) / STEP)) + 1; ni = int(round((math.ceil(e2 / STEP) * STEP - lo0) / STEP)) + 1
glat = la0 + np.arange(nj) * STEP; glon = lo0 + np.arange(ni) * STEP
GL, GO = np.meshgrid(glat, glon, indexing='ij')
xyz = lambda la, lo: np.stack([np.cos(np.radians(la)) * np.cos(np.radians(lo)), np.cos(np.radians(la)) * np.sin(np.radians(lo)), np.sin(np.radians(la))], -1)
tree = cKDTree(xyz(lat[sel], lon[sel]))
d, ix = tree.query(xyz(GL.ravel(), GO.ravel()), k=3)
w = 1 / np.maximum(d, 1e-9) ** 2; w /= w.sum(1, keepdims=True)
out = d[:, 0] > math.radians(SPACING * 1.5)   # outside the model's area
idx = sel[ix]

def job(a):
    v, h = a
    b = get(f'{BASE}{v}/r/{run}/s/{fname(h)}')
    if not b: return None
    V = decode(b)[idx]; ok = ~np.isnan(V); ws = np.where(ok, w, 0); sw = ws.sum(1)
    g = (np.where(ok, V, 0) * ws).sum(1) / np.where(sw > 0, sw, 1); g[(sw < 0.5) | out] = np.nan   # only where most of the weight has data
    g = g.astype(np.float32)
    return (VARS[v], R + h * H, g)
with cf.ThreadPoolExecutor(8) as ex: res = [x for x in ex.map(job, [(v, h) for h in steps for v in VARS]) if x]
log(f'run {urllib.parse.unquote(run)}: {len(res)} polja, mreža {ni}×{nj} od {la0:.3f}N {lo0:.3f}E')
if not res: sys.exit(f'ICON-{kind.upper()}: nijedno polje')
hdr = {'run': R, 'grid': {'la1': la0, 'la2': la0 + (nj - 1) * STEP, 'lo1': lo0, 'di': STEP, 'dj': STEP, 'ni': ni, 'nj': nj, 'scan': 0x40},
       'msgs': [{'name': n, 'valid': t} for n, t, _ in res]}
hb = json.dumps(hdr).encode()
with open(OUT, 'wb') as f:
    f.write(b'CTWN' + struct.pack('<I', len(hb)) + hb)
    for _, _, g in res: f.write(g.astype('<f4').tobytes())
