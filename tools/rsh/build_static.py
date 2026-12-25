# Clock the RSH – static charts for the Sydney–Hobart waters: coast.json, depth.bin.gz (same formats as the Adriatic app).
#   coast: OpenStreetMap land polygons (ODbL) · depths: Geoscience Australia AusBathyTopo 250 m (CC BY 4.0), otherwise
#   NOAA ETOPO 2022 15" (public domain). Needs: rasterio, shapely, pyogrio, numpy. Usage: python3 build_static.py <out dir>
import sys, os, json, gzip, struct, urllib.request, time
import numpy as np
from concurrent.futures import ThreadPoolExecutor
S, N, W, E, D = -44.3, -32.9, 146.4, 153.6, 0.0025
out = sys.argv[1]; os.makedirs(out, exist_ok=True); t0 = time.time(); log = lambda *a: print(round(time.time() - t0), *a, flush=True)
NR, NC = round((N - S) / D), round((E - W) / D)
def dl(url, path):
    q = urllib.request.Request(url, headers={'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'})
    with urllib.request.urlopen(q, timeout=180) as r, open(path, 'wb') as f:
        while (b := r.read(1 << 22)): f.write(b)
    log(path, os.path.getsize(path) >> 20, 'MB'); return path
import rasterio, shapely
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling
import pyogrio
from shapely.geometry import box, Polygon
from shapely.geometry.polygon import orient
def aus():
    u = f'https://warehouse.ausseabed.gov.au/geoserver/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=ausseabed__AusBathyTopo__Australia__Bathymetry__250m_2026_OV&subset=Lat({S-.05},{N+.05})&subset=Long({W-.05},{E+.05})&format=image/geotiff'
    return dl(u, '/tmp/aus.tif')
def etopo(t): return dl(f'https://www.ngdc.noaa.gov/thredds/fileServer/global/ETOPO2022/15s/15s_surface_elev_netcdf/ETOPO_2022_v1_15s_{t}_surface.nc', f'/tmp/{t}.nc')
def osm(): return dl('https://osmdata.openstreetmap.de/download/land-polygons-split-4326.zip', '/tmp/land.zip')
def quiet(f, *a):
    try: return f(*a)
    except Exception as e: log('!!', f.__name__, repr(e)[:200]); return None
with ThreadPoolExecutor(4) as ex:
    fa, fo, e1, e2 = ex.submit(quiet, aus), ex.submit(osm), ex.submit(quiet, etopo, 'S30E135'), ex.submit(quiet, etopo, 'S30E150')
T = from_origin(W, N, D, D)
z = np.full((NR, NC), np.nan, 'f4'); src = None
if fa.result():
    with rasterio.open(fa.result()) as r:
        log('AusBathyTopo', r.count, r.dtypes, r.shape, r.crs, r.nodata); a = r.read(1); log('raspon', np.nanmin(a), np.nanmax(a))
        if r.count == 1 and r.dtypes[0].startswith('float'):
            reproject(rasterio.band(r, 1), z, dst_transform=T, dst_crs='EPSG:4326', dst_nodata=np.nan, resampling=Resampling.bilinear); src = 'Geoscience Australia AusBathyTopo 250 m (2026)'
for f in (e1, e2):
    if not f.result(): continue
    e = np.full((NR, NC), np.nan, 'f4')
    with rasterio.open(f'netcdf:{f.result()}:z') as r: reproject(rasterio.band(r, 1), e, src_crs='EPSG:4326', dst_transform=T, dst_crs='EPSG:4326', dst_nodata=np.nan, resampling=Resampling.bilinear)
    both = np.isfinite(e) & np.isfinite(z); log('ETOPO', f.result(), int(np.isfinite(e).sum()), 'razlika prema AusBathyTopo (medijan |m|)', float(np.median(np.abs(e[both] - z[both]))) if both.any() else '-')
    z = np.where(np.isfinite(z), z, e); src = src or 'NOAA ETOPO 2022 15"'
fo.result(); g = pyogrio.read_dataframe('/vsizip//tmp/land.zip/land-polygons-split-4326/land_polygons.shp', bbox=(W, S, E, N)).geometry.values; log('OSM poligona', len(g))
land = shapely.intersection(shapely.union_all(g, grid_size=1e-7), box(W, S, E, N)); log('kopno spojeno', land.geom_type)
# Sydney Harbour is mapped as water inside the land (the OSM coastline closes it at the Heads): cut it out
def harbour():
    from shapely.geometry import LineString
    from shapely.ops import polygonize, unary_union
    q = '[out:json][timeout:60];(relation["natural"~"^(water|bay)$"](-33.880,151.16,-33.790,151.30);way["natural"="water"](-33.880,151.16,-33.790,151.30););out geom;'
    for host in ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'):
        try:
            j = json.load(urllib.request.urlopen(urllib.request.Request(host, data=q.encode(), headers={'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}), timeout=90)); break
        except Exception as e: log(host, repr(e)[:150])
    else: return None
    out = []
    for e in j['elements']:
        ways = [('outer', e['geometry'])] if e['type'] == 'way' else [(m.get('role'), m['geometry']) for m in e.get('members', []) if m.get('geometry')]
        ls = {k: [LineString([(p['lon'], p['lat']) for p in w]) for r, w in ways if (r == 'inner') == (k == 'inner') and len(w) > 1] for k in ('outer', 'inner')}
        o = unary_union(list(polygonize(unary_union(ls['outer']))) if ls['outer'] else []); i = unary_union(list(polygonize(unary_union(ls['inner']))) if ls['inner'] else [])
        a = o.difference(i) if not i.is_empty else o
        if a.area > 5e-5: log('voda', e['type'], e['id'], e.get('tags', {}).get('name'), round(a.area * 1e4, 2), [round(x, 3) for x in a.bounds]); out.append(a)
    return unary_union(out) if out else None
hb = quiet(harbour)
if hb is not None: land = shapely.difference(land, shapely.intersection(hb, box(151.0, -33.90, 151.32, -33.77)))
L = rasterize([(land, 1)], out_shape=(NR, NC), transform=T, dtype='u1').astype(bool)
d = -z; c = np.full((NR, NC), 255, 'u1')
c = np.where(d < 10, np.clip(np.round(d * 10), 1, 100), np.where(d < 50, np.clip(101 + np.floor((d - 10) * 2), 101, 180), np.clip(181 + np.floor((d - 50) / 17), 181, 254)))
c = np.where(np.isfinite(d) & (d > 0.05), c, 255).astype('u1'); c[L] = 0
log('kopno %', round(100 * L.mean(), 2), 'more bez dubine', int(((c == 255)).sum()), src)
for n, la, lo in (('Sydney Heads', -33.832, 151.288), ('Start', -33.849, 151.260), ('luka', -33.838, 151.275), ('Tasman Island izvan', -43.25, 148.0), ('Storm Bay', -43.15, 147.55), ('Derwent', -42.95, 147.37), ('cilj', -42.887, 147.342), ('Bass Strait', -39.5, 148.5), ('Tasman more', -36.5, 151.0)):
    r, k = int((N - la) / D), int((lo - W) / D); log(n, 'kod', int(c[r, k]), 'dubina', round(float(d[r, k]), 1))
with gzip.open(f'{out}/depth.bin.gz', 'wb', 9) as f: f.write(b'CTWD' + struct.pack('<II', NR, NC) + struct.pack('<4d', S, N, W, E) + c.tobytes())
SC = 100000; lines = []
def enc(co):
    o, px, py = [], 0, 0
    for x, y in co:
        ix, iy = round(x * SC), round(y * SC)
        if o and ix == px and iy == py: continue
        o += [ix - px, iy - py]; px, py = ix, iy
    return o
for p in getattr(land.simplify(0.00025, preserve_topology=True), 'geoms', [land]):
    if p.area < 4e-7: continue
    p = orient(p, 1.0); lines.append({'p': enc(p.exterior.coords), 'c': 1})
    lines += [{'p': enc(h.coords), 'c': 1} for h in p.interiors if Polygon(h).area > 4e-7]
json.dump({'scale': SC, 'source': 'OpenStreetMap', 'depth': src, 'clip': [W, S, E, N], 'lines': lines}, open(f'{out}/coast.json', 'w'), separators=(',', ':'))
log('obala', len(lines), 'linija', sum(len(l['p']) for l in lines) // 2, 'točaka', os.path.getsize(f'{out}/coast.json') >> 10, 'kB; dubine', os.path.getsize(f'{out}/depth.bin.gz') >> 10, 'kB')
