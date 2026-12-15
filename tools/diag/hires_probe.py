"""Probe 2: GeoSphere C-LAEF 1 km at sea points; ARSO nwp zip contents and grid."""
import json, urllib.request, io, zipfile, sys, subprocess
UA = {'User-Agent': 'ClockTheWind-probe/1.0'}
def raw(url, binary=False):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
            b = r.read(); return r.status, b if binary else b.decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read()[:300].decode('utf-8', 'replace')
    except Exception as e:
        return None, repr(e)[:300]
st, t = raw('https://dataset.api.hub.geosphere.at/v1/grid/forecast/nwp-v2-1h-1km/metadata')
m = json.loads(t)
print('C-LAEF', m.get('title'), '| res', m.get('spatial_resolution_m'), '| freq', m.get('frequency'), '| len', m.get('forecast_length'), m.get('max_forecast_offset'))
print('  reftimes', m.get('available_forecast_reftimes')[-6:] if m.get('available_forecast_reftimes') else None)
print('  bbox', m.get('bbox'), 'outer', m.get('bbox_outer'), 'grid_bounds', m.get('grid_bounds'))
for name, la, lo in (('Rijeka', 45.33, 14.44), ('Kvarnerić', 44.70, 14.60), ('Žirje', 43.65, 15.66), ('Jabuka', 43.10, 15.46), ('Split', 43.50, 16.40), ('Vis', 43.06, 16.18), ('V. Luka', 42.97, 16.70), ('Lastovo', 42.77, 16.90)):
    st, t = raw(f'https://dataset.api.hub.geosphere.at/v1/timeseries/forecast/nwp-v2-1h-1km?parameters=10u,10v,10fg&lat_lon={la},{lo}')
    if st == 200:
        d = json.loads(t); f = d['features'][0]; p = f['properties']['parameters']; ts = d.get('timestamps', [])
        u, v, g = p['10u']['data'], p['10v']['data'], p['10fg']['data']
        ok = [i for i in range(len(u)) if u[i] is not None]
        if ok:
            i = ok[min(6, len(ok) - 1)]; sp = (u[i] ** 2 + v[i] ** 2) ** .5 * 1.943844
            print(f'  {name:10s} 200 grid {f["geometry"]["coordinates"]} steps {len(ok)}/{len(u)} {ts[i]} {sp:.1f} kn gust {g[i] * 1.943844 if g[i] is not None else None}')
        else: print(f'  {name:10s} 200 all null')
    else: print(f'  {name:10s}', st, str(t)[:160])
print('== ARSO nwp zip')
st, b = raw('https://meteo.arso.gov.si/uploads/probase/www/model/data/', False)
import re
z = [x for x in re.findall(r'href="\./([^"]+\.zip)"', b)][:1]
if z:
    st, data = raw('https://meteo.arso.gov.si/uploads/probase/www/model/data/' + z[0], True)
    print(' ', z[0], st, len(data) if isinstance(data, bytes) else data)
    if isinstance(data, bytes):
        zf = zipfile.ZipFile(io.BytesIO(data)); names = zf.namelist(); print('  files', len(names), names[:12])
        g = next((n for n in names if not n.endswith('/')), None)
        if g:
            open('/tmp/arso1', 'wb').write(zf.read(g))
            subprocess.run('pip install -q eccodes >/dev/null 2>&1; python3 -m eccodes selfcheck >/dev/null 2>&1; true', shell=True)
            try:
                import eccodes as E
                with open('/tmp/arso1', 'rb') as fh:
                    k = 0
                    while k < 400:
                        h = E.codes_grib_new_from_file(fh)
                        if h is None: break
                        k += 1
                        if k <= 3 or E.codes_get(h, 'shortName') in ('10u', '10v', '10fg', 'u', 'v'):
                            keys = {x: E.codes_get(h, x) for x in ('shortName', 'level', 'gridType', 'Ni', 'Nj', 'latitudeOfFirstGridPointInDegrees', 'longitudeOfFirstGridPointInDegrees', 'latitudeOfLastGridPointInDegrees', 'longitudeOfLastGridPointInDegrees', 'stepRange', 'dataDate', 'dataTime') if E.codes_is_defined(h, x)}
                            try: keys['DxInMetres'] = E.codes_get(h, 'DxInMetres')
                            except Exception: pass
                            print('  ', keys)
                            if k > 3: E.codes_release(h); break
                        E.codes_release(h)
                    print('  messages read', k)
            except Exception as e:
                print('  grib read failed', e)
