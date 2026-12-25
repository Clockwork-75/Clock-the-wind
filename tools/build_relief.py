"""Clock the Wind – relief of the land (and a soft one of the seabed) as pictures that live inside the app, so mountains and
islands show from any distance and offline.
Land: Terrain Tiles on AWS (terrarium; EU-DEM/Copernicus, SRTM and others – open data). Seabed: EMODnet Bathymetry DTM (WCS).
Pictures are in Web Mercator, so the app only has to stretch them. 
→ data/relief/ad.webp, eu.webp and three levels of tiles of 1024 px named by their Web Mercator tile (rZ_X_Y): r8 ≈ 110 m,
  r9 ≈ 55 m, r10 ≈ 27 m per pixel (= the resolution of the source). Seabed: s8_X_Y from the original EMODnet DTM (~115 m), index.json
"""
import functools, io, json, math, os, time, urllib.request, concurrent.futures as F
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt, zoom as nzoom
# KOPNO=topo: the same pictures as a topographic map (heights and shading only, no photograph) → data/relief/topo/ – the default land.
# Without it: in the colours of the satellite photograph → data/relief/ – only for "Satelitska snimka".
TOPO = os.environ.get('KOPNO') == 'topo'; DIR = 'data/relief/topo' if TOPO else 'data/relief'
URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
mx = lambda lon: (lon + 180) / 360
my = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
unlat = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y))))
# true colour of the land: Sentinel-2 cloudless 2016 by EOX (CC BY 4.0, contains modified Copernicus Sentinel data), same tile grid
S2 = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'
@functools.lru_cache(maxsize=3000)
def photo(a):
    z, x, y = a
    for k in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(S2.format(z=z, x=x, y=y), headers={'User-Agent': 'Mozilla/5.0 (chart relief builder)'}), timeout=30) as r: return a, np.asarray(Image.open(io.BytesIO(r.read())).convert('RGB'), dtype=np.float32)
        except Exception as e: time.sleep(1 + 2 * k); err = e
    raise RuntimeError(f'S2 {a}: {err}')
def colour(C, E):
    """the photograph as a light chart colour: brighter, greens and karst kept apart, high summits pale"""
    ix = distance_transform_edt(E <= 0, return_distances=False, return_indices=True) if (E <= 0).any() and (E > 0).any() else None
    if ix is not None: C = C[ix[0], ix[1]]       # the sea takes the colour of the nearest land: no blue rim inside the coastline, and a small file
    c = np.clip((C / 255 - np.array([.045, .055, .097])) * np.array([1.2, 1.12, 1.1]), .015, 1); l = c @ np.array([.3, .59, .11])      # the blue haze of the air is taken away: olive, sand and rock
    L = np.interp(l, [.02, .10, .18, .28, .42, .6, 1], [.50, .60, .70, .79, .87, .94, 1]); hue = c / l[..., None]
    rgb = L[..., None] * (1 + (hue - 1) * .68)
    hyp = np.stack([np.interp(E, [q[0] for q in STOPS], [q[1][k] for q in STOPS]) for k in range(3)], -1) / 255
    return np.clip(rgb * .82 + hyp * .18, 0, 1) * 255
@functools.lru_cache(maxsize=3000)
def tile(a):
    z, x, y = a
    for k in range(4):
        try:
            with urllib.request.urlopen(URL.format(z=z, x=x, y=y), timeout=30) as r: im = np.asarray(Image.open(io.BytesIO(r.read())).convert('RGB'), dtype=np.float32)
            return a, im[..., 0] * 256 + im[..., 1] + im[..., 2] / 256 - 32768
        except Exception as e:
            time.sleep(1 + k); err = e
    raise RuntimeError(f'{a}: {err}')
def mosaic(z, w, s, e, n, get=None):
    N = 2 ** z; x0, x1, y0, y1 = int(mx(w) * N), int(mx(e) * N), int(my(n) * N), int(my(s) * N)
    M = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256) + ((3,) if get else ()), np.float32)
    with F.ThreadPoolExecutor(8 if get else 16) as ex:
        for (_, x, y), t in ex.map(get or tile, [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]): M[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t
    P = N * 256; a, b, c, d = round(mx(w) * P), round(mx(e) * P), round(my(n) * P), round(my(s) * P)
    return M[c - y0 * 256:d - y0 * 256, a - x0 * 256:b - x0 * 256], [a / P, c / P, b / P, d / P]
def light(E, res, ex):
    """light mostly from the north-west, a little from the other sides, so ridges along the coast (Velebit, Biokovo, the islands) all show"""
    gy, gx = np.gradient(E * ex, res); out = 0; n = np.sqrt(1 + gx ** 2 + gy ** 2)
    for az, w in ((315, .62), (270, .14), (0, .14), (225, .10)):
        a = math.radians(az); al = math.radians(45); lx, ly, lz = math.sin(a) * math.cos(al), -math.cos(a) * math.cos(al), math.sin(al)
        out = out + w * np.clip((-gx * lx - gy * ly + lz) / n, 0, None)
    return out / math.sin(math.radians(45))
STOPS = [(0, (243, 232, 200)), (60, (236, 226, 193)), (250, (223, 211, 172)), (600, (207, 190, 148)), (1000, (193, 172, 131)), (1500, (182, 161, 130)), (2000, (206, 194, 174)), (2700, (240, 238, 234)), (4500, (252, 252, 252))]
TINT = [(0, (247, 246, 238)), (120, (245, 244, 234)), (400, (241, 238, 226)), (800, (236, 231, 217)), (1300, (233, 227, 215)), (1800, (241, 238, 232)), (2400, (252, 252, 252)), (4500, (255, 255, 255))]
def topo(E, res, ex):
    E = np.maximum(E, 0); H = np.where(E < 1, 0, E ** .88 * 2.2); L = .72 * light(H, res, ex * .8) + .28 * light(gaussian_filter(H, 5), res, ex * 1.6)      # the small ribs and the big shapes together
    rgb = np.stack([np.interp(E, [q[0] for q in TINT], [q[1][k] for q in TINT]) for k in range(3)], -1); f = np.clip(1 + (L - 1) * .85, .46, 1.05)[..., None]
    return Image.fromarray(np.clip(rgb * f * (1 + (np.array([.985, .99, 1.02]) - 1) * (1 - f) * 2), 0, 255).astype(np.uint8))      # neutral grey shadows
def paint(E, res, ex, C=None):
    if TOPO: return topo(E, res, ex)
    E = np.maximum(E, 0); L = light(np.where(E < 1, 0, E ** .88 * 2.2), res, ex)
    rgb = np.stack([np.interp(E, [s[0] for s in STOPS], [s[1][k] for s in STOPS]) for k in range(3)], -1)
    if C is not None: rgb = colour(C, E)
    f = np.clip(1 + (L - 1) * .95, .42, 1.22)[..., None]
    shadow = np.array([.93, .97, 1.08])     # shadows a little bluish: the slopes read as slopes, not as dirt
    rgb = rgb * f * np.where(f < 1, 1 + (shadow - 1) * (1 - f) * 1.6, 1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
info = {}
os.makedirs(DIR, exist_ok=True); OLD = json.load(open('data/relief/index.json')) if os.path.exists('data/relief/index.json') else {}   # files are overwritten; the seabed is rebuilt only when it is missing
def save(im, name, box, q, fade=0):
    if fade:     # soft edges: the pictures melt into each other and into the plain land around
        a = np.minimum(np.minimum(np.arange(im.height), np.arange(im.height)[::-1])[:, None], np.minimum(np.arange(im.width), np.arange(im.width)[::-1])[None])
        im.putalpha(Image.fromarray((np.clip(a / fade, 0, 1) * 255).astype(np.uint8)))
    im.save(f'{DIR}/{name}.webp', quality=q, method=6)
    info[name] = {'box': [round(v, 8) for v in box], 'w': im.width, 'h': im.height}; print(name, im.size, os.path.getsize(f'{DIR}/{name}.webp') // 1024, 'kB', flush=True)
GR = 40075016.7 * math.cos(math.radians(44))
E9, box = mosaic(9, 11.2, 40.9, 20.4, 46.8)
k = .78; E = nzoom(gaussian_filter(E9, .5), k, order=1)
C = None
if not TOPO: C9, _ = mosaic(9, 11.2, 40.9, 20.4, 46.8, photo); C = np.stack([nzoom(gaussian_filter(C9[..., i], .5), k, order=1) for i in range(3)], -1); print('S2', C9.shape, C9.mean((0, 1)), flush=True); del C9
save(paint(E, GR / (512 * 256) / k, 2.1, C), 'ad', box, 82, 70)
E, bx = mosaic(6, -8, 32, 32, 50); save(paint(E, GR / (64 * 256), 4.4, None if TOPO else mosaic(6, -8, 32, 32, 50, photo)[0]), 'eu', bx, 78, 90)
# how far from the sea a place is (from the coarse elevations): the finest tiles only along the coast
P9 = 512 * 256; ox, oy = round(box[0] * P9), round(box[1] * P9); sea = E9[::8, ::8] <= 0
from scipy.ndimage import label, distance_transform_edt
lb, n = label(sea); big = np.argmax(np.bincount(lb.ravel())[1:]) + 1; km = distance_transform_edt(lb != big) * 8 * GR / P9 / 1000; print('more', round((lb == big).mean(), 2), 'km max', km.max())
def near(z, x, y):
    if z < 8: return 0, 1
    # (km to the open sea, share of land) of a tile
    s = 512 * 256 / 2 ** z; a, b, c, d = [int(v / 8) for v in (y * s - oy, (y + 1) * s - oy, x * s - ox, (x + 1) * s - ox)]
    a, c = max(a, 0), max(c, 0); q = km[a:b + 1, c:d + 1]; e = E9[a * 8:(b + 1) * 8, c * 8:(d + 1) * 8]; return (q.min(), (e > 0).mean()) if q.size else (1e9, 0)
def one(a):
    z, x, y, ex_, q = a; n = 2 ** (z + 2); M = np.zeros((1536, 1536), np.float32)
    for j in range(-1, 5):
        for i in range(-1, 5): M[(j + 1) * 256:(j + 2) * 256, (i + 1) * 256:(i + 2) * 256] = tile((z + 2, x * 4 + i, y * 4 + j))[1]
    M = M[240:1296, 240:1296]
    if (M[16:-16, 16:-16] > 2).mean() < .0003: return None
    C = np.zeros((1536, 1536, 3), np.float32)
    for j in range(-1, 5) if not TOPO else ():
        for i in range(-1, 5): C[(j + 1) * 256:(j + 2) * 256, (i + 1) * 256:(i + 2) * 256] = photo((z + 2, x * 4 + i, y * 4 + j))[1]
    im = paint(gaussian_filter(M, .5), GR / (n * 256), ex_, C[240:1296, 240:1296]).crop((16, 16, 1040, 1040)); fn = f'{DIR}/r{z}_{x}_{y}.webp'; im.save(fn, quality=q, method=5); return x, y, os.path.getsize(fn)
def level(z, w, s, e, n, dist, ex_, q):
    N = 2 ** z; L = [(z, x, y, ex_, q) for x in range(int(mx(w) * N), int(mx(e) * N) + 1) for y in range(int(my(n) * N), int(my(s) * N) + 1) if near(z, x, y)[0] <= dist]
    with F.ThreadPoolExecutor(8) as ex: R = [r for r in ex.map(one, L) if r]
    info.setdefault('tiles', {})[str(z)] = [[r[0], r[1]] for r in R]; print('razina', z, len(L), '→', len(R), 'pločica', sum(r[2] for r in R) // 1024, 'kB', flush=True)
level(6, 5.5, 34.5, 27.5, 48.0, 1e8, 3.0, 78)
level(8, 12.0, 41.3, 19.6, 45.95, 150, 1.7, 82)
level(9, 12.6, 41.6, 19.6, 45.95, 70, 1.4, 82)
level(10, 13.2, 41.75, 19.4, 45.9, 28, 1.1, 82)
if TOPO:      # the same grid as the photographic set: one index for both
    same = all(sorted(info['tiles'][z]) == sorted(OLD['tiles'][z]) for z in OLD['tiles']) and all(info[k_]['box'] == OLD[k_]['box'] for k_ in ('ad', 'eu')); print('ista mreža:', same); assert same; raise SystemExit
if OLD.get('sea'):
    info['sea'], info['seaBox'] = OLD['sea'], OLD['seaBox']; json.dump(info, open('data/relief/index.json', 'w'), separators=(',', ':')); raise SystemExit
# ---- seabed: the original survey grid, light from the north-west; two scales, so both the shelf edges and the small rocks and canals show
W, S, E_, N = 12.0, 41.6, 19.9, 46.0; R = 960      # 1/16 minute
def wcs(t):
    w, s, e, n = t
    u = f'https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=emodnet__mean&subset=Lat({s:.6f},{n:.6f})&subset=Long({w:.6f},{e:.6f})&format=image/tiff'
    for k_ in range(4):
        try:
            with urllib.request.urlopen(u, timeout=90) as r: b = r.read()
            return t, np.asarray(Image.open(io.BytesIO(b)), np.float32)
        except Exception as ex_: time.sleep(3); er = ex_
    raise RuntimeError(f'EMODnet {t}: {er} {b[-400:] if "b" in dir() else ""}')
cap = urllib.request.urlopen('https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCapabilities', timeout=60).read().decode('utf8', 'replace')
import re; print('EMODnet slojevi', re.findall(r'CoverageId>([^<]+)', cap)[:80], flush=True)
nr, nc = round((N - S) * R), round((E_ - W) * R); D = np.full((nr, nc), np.nan, np.float32); st = 1.1; T = []
y = S
while y < N - 1e-9:
    x = W
    while x < E_ - 1e-9: T.append((x, y, min(x + st, E_), min(y + st, N))); x += st
    y += st
with F.ThreadPoolExecutor(4) as ex:
    for (w, s, e, n), a in ex.map(wcs, T):
        r0, c0, r1, c1 = round((N - n) * R), round((w - W) * R), min(nr, round((N - s) * R)), min(nc, round((e - W) * R)); h, v = r1 - r0, c1 - c0
        if r0 == 0 and c0 == 0: print('EMODnet komad', a.shape, 'očekivano', (h, v))
        D[r0:r1, c0:c1] = a[np.ix_(((np.arange(h) + .5) / h * a.shape[0]).astype(int), ((np.arange(v) + .5) / v * a.shape[1]).astype(int))]
bad = ~np.isfinite(D) | (D > 0) | (D < -6000); print('EMODnet', D.shape, 'kopno/bez podatka', round(bad.mean(), 3), 'najdublje', D[~bad].min(), flush=True)
ix = distance_transform_edt(bad, return_distances=False, return_indices=True); D = D[ix[0], ix[1]]      # under the land: the nearest depth, no false cliffs at the coast
from scipy.ndimage import map_coordinates
def seabed(x, y):
    z, px, pad = 8, 1024, 24; q = (np.arange(-pad, px + pad) + .5) / px
    lon = (x + q) / 256 * 360 - 180; lat = np.array([unlat((y + v) / 256) for v in q])
    if lon[-1] < W or lon[0] > E_ or lat[0] < S or lat[-1] > N: return None
    rr, cc = (N - lat) * R - .5, (lon - W) * R - .5; G = map_coordinates(D, np.meshgrid(rr, cc, indexing='ij'), order=1, mode='nearest')
    B = map_coordinates(bad.astype(np.float32), np.meshgrid(rr, cc, indexing='ij'), order=1, mode='nearest')
    # slopes of a flat shelf and of the South Adriatic pit in one picture: depth on a square-root-like scale
    H_ = -26 * np.log1p(np.maximum(-G, 0) / 26); res = GR / (256 * 1024)
    L = .62 * light(gaussian_filter(H_, .6), res, 40) + .38 * light(gaussian_filter(H_, 4), res, 80)
    g = np.clip(.965 + (L - 1) * .85, .42, 1.0); g = g + (0.965 - g) * np.clip(B * 1.5, 0, 1)
    im = Image.fromarray(np.clip(g * 255, 0, 255).astype(np.uint8)).crop((pad, pad, pad + px, pad + px)); fn = f'data/relief/s8_{x}_{y}.webp'; im.convert('RGB').save(fn, quality=78, method=6); return x, y, os.path.getsize(fn)
R_ = [r for r in (seabed(x, y) for x in range(int(mx(W) * 256), int(mx(E_) * 256) + 1) for y in range(int(my(N) * 256), int(my(S) * 256) + 1)) if r]
info['sea'] = [[r[0], r[1]] for r in R_]; info['seaBox'] = [W, S, E_, N]; print('dno', len(R_), 'pločica', sum(r[2] for r in R_) // 1024, 'kB')
json.dump(info, open('data/relief/index.json', 'w'), separators=(',', ':')); print({k_: (v if k_ in ('ad', 'eu') else '…') for k_, v in info.items()})
