"""Clock the Wind – relief of the land (and a soft one of the seabed) as pictures that live inside the app, so mountains and
islands show from any distance and offline.
Land: Terrain Tiles on AWS (terrarium; EU-DEM/Copernicus, SRTM and others – open data). Seabed: the same source.
Pictures are in Web Mercator, so the app only has to stretch them. 
→ data/relief/ad.webp, eu.webp, sea.webp and r8_X_Y.webp (the Croatian coast twice as fine: Web Mercator tiles of zoom 8, 1024 px), index.json
"""
import io, json, math, time, urllib.request, concurrent.futures as F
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
STOPS = [(0, (243, 232, 200)), (60, (236, 226, 193)), (250, (223, 211, 172)), (600, (207, 190, 148)), (1000, (193, 172, 131)), (1500, (182, 161, 130)), (2000, (206, 194, 174)), (2700, (240, 238, 234)), (4500, (252, 252, 252))]
def paint(E, res, ex):
    E = np.maximum(E, 0); L = light(np.where(E < 1, 0, E ** .88 * 2.2), res, ex)
    rgb = np.stack([np.interp(E, [s[0] for s in STOPS], [s[1][k] for s in STOPS]) for k in range(3)], -1)
    f = np.clip(1 + (L - 1) * .95, .42, 1.22)[..., None]
    shadow = np.array([.93, .97, 1.08])     # shadows a little bluish: the slopes read as slopes, not as dirt
    rgb = rgb * f * np.where(f < 1, 1 + (shadow - 1) * (1 - f) * 1.6, 1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
info = {}
import os, shutil
shutil.rmtree('data/relief', ignore_errors=True); os.makedirs('data/relief')
def save(im, name, box, q, fade=0):
    if fade:     # soft edges: the pictures melt into each other and into the plain land around
        a = np.minimum(np.minimum(np.arange(im.height), np.arange(im.height)[::-1])[:, None], np.minimum(np.arange(im.width), np.arange(im.width)[::-1])[None])
        im.putalpha(Image.fromarray((np.clip(a / fade, 0, 1) * 255).astype(np.uint8)))
    im.save(f'data/relief/{name}.webp', quality=q, method=6)
    info[name] = {'box': [round(v, 8) for v in box], 'w': im.width, 'h': im.height}; print(name, im.size, os.path.getsize(f'data/relief/{name}.webp') // 1024, 'kB')
E, box = mosaic(9, 11.2, 40.9, 20.4, 46.8)
k = .78; E = nzoom(gaussian_filter(E, .5), k, order=1); print('visine', E.min(), E.max())
save(paint(E, 40075016.7 * math.cos(math.radians(44)) / (512 * 256) / k, 1.5), 'ad', box, 74, 70)
B = gaussian_filter(np.minimum(E, 0), 5)[::3, ::3]; print('dno', B.min())
L = light(B, 40075016.7 * math.cos(math.radians(44)) / (512 * 256) / k * 3, 14); save(Image.fromarray(np.clip(255 * np.clip(.93 + (L - 1) * .8, .55, 1), 0, 255).astype(np.uint8)).convert('RGB'), 'sea', box, 60)
E, box = mosaic(6, -8, 32, 32, 50)
save(paint(E, 40075016.7 * math.cos(math.radians(44)) / (64 * 256), 6), 'eu', box, 70, 90)
# the Croatian coast and the open Adriatic islands: twice as fine
X0, X1, Y0, Y1 = int(mx(12.95) * 256), int(mx(18.7) * 256), int(my(45.6) * 256), int(my(42.15) * 256); tiles = []
m = 1e-4; E, bx = mosaic(10, X0 / 256 * 360 - 180 + m, unlat((Y1 + 1) / 256) + m, (X1 + 1) / 256 * 360 - 180 - m, unlat(Y0 / 256) - m)
E = np.pad(E, ((0, (Y1 - Y0 + 1) * 1024 - E.shape[0]), (0, (X1 - X0 + 1) * 1024 - E.shape[1])), mode='edge') if E.shape != ((Y1 - Y0 + 1) * 1024, (X1 - X0 + 1) * 1024) else E
big = np.asarray(paint(gaussian_filter(E, .6), 40075016.7 * math.cos(math.radians(44)) / (1024 * 256), 1.15)); tot = 0
for ty in range(Y0, Y1 + 1):
    for tx in range(X0, X1 + 1):
        sl = (slice((ty - Y0) * 1024, (ty - Y0 + 1) * 1024), slice((tx - X0) * 1024, (tx - X0 + 1) * 1024))
        if (E[sl] > 3).mean() < .0004: continue      # open sea only
        Image.fromarray(big[sl]).save(f'data/relief/r8_{tx}_{ty}.webp', quality=68, method=6); tot += os.path.getsize(f'data/relief/r8_{tx}_{ty}.webp'); tiles.append([tx, ty])
info['tiles'] = tiles; print('relief pločice', len(tiles), tot // 1024, 'kB', big.shape)
json.dump(info, open('data/relief/index.json', 'w')); print(info)
