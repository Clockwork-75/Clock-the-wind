"""Clock the Wind – relief of the land (and a soft one of the seabed) as pictures that live inside the app, so mountains and
islands show from any distance and offline.
Land: Terrain Tiles on AWS (terrarium; EU-DEM/Copernicus, SRTM and others – open data). Seabed: our EMODnet depth grid.
Pictures are in Web Mercator, so the app only has to stretch them. → data/relief_ad.webp, relief_eu.webp, relief_sea.webp, relief.json
"""
import io, json, math, gzip, struct, time, urllib.request, concurrent.futures as F
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom as nzoom
URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
mx = lambda lon: (lon + 180) / 360
my = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
unlat = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y))))
def tile(a):
    z, x, y = a
    for k in range(4):
        try:
            with urllib.request.urlopen(URL.format(z=z, x=x, y=y), timeout=30) as r: im = np.asarray(Image.open(io.BytesIO(r.read())).convert('RGB'), dtype=np.float32)
            return a, im[..., 0] * 256 + im[..., 1] + im[..., 2] / 256 - 32768
        except Exception as e:
            time.sleep(1 + k); err = e
    raise RuntimeError(f'{a}: {err}')
def mosaic(z, w, s, e, n):
    N = 2 ** z; x0, x1, y0, y1 = int(mx(w) * N), int(mx(e) * N), int(my(n) * N), int(my(s) * N)
    M = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    with F.ThreadPoolExecutor(16) as ex:
        for (_, x, y), t in ex.map(tile, [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]): M[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t
    P = N * 256; a, b, c, d = round(mx(w) * P), round(mx(e) * P), round(my(n) * P), round(my(s) * P)
    return M[c - y0 * 256:d - y0 * 256, a - x0 * 256:b - x0 * 256], [a / P, c / P, b / P, d / P]
def light(E, res, ex):
    """light mostly from the north-west, a little from the other sides, so ridges along the coast (Velebit, Biokovo, the islands) all show"""
    gy, gx = np.gradient(E * ex, res); out = 0; n = np.sqrt(1 + gx ** 2 + gy ** 2)
    for az, w in ((315, .62), (270, .14), (0, .14), (225, .10)):
        a = math.radians(az); al = math.radians(45); lx, ly, lz = math.sin(a) * math.cos(al), -math.cos(a) * math.cos(al), math.sin(al)
        out = out + w * np.clip((-gx * lx - gy * ly + lz) / n, 0, None)
    return out / math.sin(math.radians(45))
STOPS = [(0, (243, 232, 200)), (60, (238, 227, 188)), (250, (226, 215, 168)), (600, (211, 196, 146)), (1000, (196, 176, 130)), (1500, (184, 163, 128)), (2000, (206, 194, 174)), (2700, (240, 238, 234)), (4500, (252, 252, 252))]
def paint(E, res, ex):
    E = np.maximum(E, 0); L = light(np.where(E < 1, 0, E ** .88 * 2.2), res, ex)
    rgb = np.stack([np.interp(E, [s[0] for s in STOPS], [s[1][k] for s in STOPS]) for k in range(3)], -1)
    f = np.clip(1 + (L - 1) * .95, .42, 1.22)[..., None]
    shadow = np.array([.93, .97, 1.08])     # shadows a little bluish: the slopes read as slopes, not as dirt
    rgb = rgb * f * np.where(f < 1, 1 + (shadow - 1) * (1 - f) * 1.6, 1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
info = {}
def save(im, name, box, q):
    im.save(f'data/{name}.webp', quality=q, method=6); import os
    info[name] = {'box': [round(v, 8) for v in box], 'w': im.width, 'h': im.height}; print(name, im.size, os.path.getsize(f'data/{name}.webp') // 1024, 'kB')
E, box = mosaic(9, 11.2, 40.9, 20.4, 46.8)
k = .78; E = nzoom(gaussian_filter(E, .5), k, order=1); print('visine', E.min(), E.max())
save(paint(E, 40075016.7 * math.cos(math.radians(44)) / (512 * 256) / k, 1.5), 'relief_ad', box, 72)
E, box = mosaic(6, -8, 32, 32, 50)
save(paint(E, 40075016.7 * math.cos(math.radians(44)) / (64 * 256), 6), 'relief_eu', box, 70)
# seabed: soft light over the depths, grey (multiplied over the chart colours)
b = gzip.open('data/depth.bin.gz').read(); _, NR, NC, la0, la1, lo0, lo1 = struct.unpack('<4sII4d', b[:44]); C = np.frombuffer(b, np.uint8, offset=44).reshape(NR, NC)
T = np.array([0] + [c / 10 for c in range(1, 101)] + [10 + (c - 101) * .5 + .25 for c in range(101, 181)] + [50 + (c - 181) * 17 + 8 for c in range(181, 255)] + [0], np.float32)
D = T[C]; D = gaussian_filter(D, 3.2)[::3, ::3]; H = D.shape[0]; y0, y1 = my(la1), my(la0)
rows = np.clip(((la1 - np.array([unlat(y0 + (y1 - y0) * (i + .5) / H) for i in range(H)])) / (la1 - la0) * H).astype(int), 0, H - 1)
L = light(-D[rows], 400, 9); save(Image.fromarray(np.clip(255 * np.clip(.90 + (L - 1) * .75, .55, 1), 0, 255).astype(np.uint8)).convert('RGB'), 'relief_sea', [mx(lo0), y0, mx(lo1), y1], 60)
json.dump(info, open('data/relief.json', 'w')); print(info)
