"""Probe: GeoSphere grid API for C-LAEF 1 km – formats, size limits, grid layout, timing."""
import urllib.request, urllib.parse, json, time, sys, subprocess
B = 'https://dataset.api.hub.geosphere.at/v1/grid/forecast/nwp-v2-1h-1km'
UA = {'User-Agent': 'ClockTheWind-probe/1.0'}
def req(q, n=None):
    url = B + '?' + urllib.parse.urlencode(q, doseq=True); t = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
            b = r.read(); return r.status, dict(r.headers), b, time.time() - t
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()[:600], time.time() - t
    except Exception as e:
        return None, {}, repr(e).encode()[:300], time.time() - t
st, h, b, dt = req({'parameters': ['10u', '10v', '10fg'], 'bbox': '43.0,15.0,43.2,15.3', 'output_format': 'netcdf'})
print('small netcdf', st, round(dt, 1), 's', len(b), h.get('Content-Type'), h.get('X-RateLimit-Remaining-hour') or {k: v for k, v in h.items() if 'rate' in k.lower()})
print('  head', b[:8])
open('/tmp/small.nc', 'wb').write(b)
st, h, b, dt = 0, {}, b'', 0
print('small geojson', st, round(dt, 1), len(b), b[:300])
print(subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'netCDF4', 'numpy'], capture_output=True, text=True).stderr[-400:])
import site, importlib; sys.path.append(site.getusersitepackages()); importlib.invalidate_caches()
import netCDF4 as N, numpy as np
d = N.Dataset('/tmp/small.nc'); print('  vars', {k: (v.dimensions, v.shape, getattr(v, 'units', '')) for k, v in d.variables.items()})
for k in ('lat', 'latitude', 'y'):
    if k in d.variables: a = d.variables[k][:]; print('  ', k, a[:4], '...', a[-2:], 'step', float(np.diff(a.ravel())[:1][0]) if a.size > 1 else None)
for k in ('lon', 'longitude', 'x'):
    if k in d.variables: a = d.variables[k][:]; print('  ', k, a[:4], '...', a[-2:])
print('  attrs', {k: str(getattr(d, k))[:120] for k in d.ncattrs()})
if 'time' in d.variables: tv = d.variables['time']; print('  time', tv.units, tv[:3], '...', tv[-1], 'n', len(tv))
# the real Adriatic box, the 3 parameters, the whole forecast
for box in ('43.0,12.2,45.9,17.8', '43.0,12.2,44.5,17.8'):
    st, h, b, dt = req({'parameters': ['10u', '10v', '10fg'], 'bbox': box, 'output_format': 'netcdf'})
    print('box', box, st, round(dt, 1), 's', round(len(b) / 1048576, 1), 'MB', b[:200] if st != 200 else '')
    if st == 200:
        open('/tmp/big.nc', 'wb').write(b); d = N.Dataset('/tmp/big.nc')
        print('   shapes', {k: v.shape for k, v in d.variables.items()})
        u = d.variables['10u'][:]; print('   nan share', float(np.ma.count_masked(u)) / u.size if np.ma.isMaskedArray(u) else float(np.isnan(u).mean()))
        break
