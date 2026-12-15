"""Probe: what EUMETNET MeteoGate (E-SOH, EDR API) offers for the Adriatic – stations, parameters, freshness, licence."""
import json, urllib.request, urllib.parse, datetime as dt, collections

BASE = 'https://observations.meteogate.eu'
UA = {'User-Agent': 'ClockTheWind-probe/1.0', 'Accept': 'application/json'}

def get(path, **q):
    url = BASE + path + ('?' + urllib.parse.urlencode(q) if q else '')
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
            return r.status, json.loads(r.read().decode('utf-8', 'replace'))
    except urllib.error.HTTPError as e:
        return e.code, (e.read()[:400].decode('utf-8', 'replace'))
    except Exception as e:
        return None, repr(e)[:300]

print('== /collections')
st, c = get('/collections')
print(st, [x.get('id') for x in c.get('collections', [])] if isinstance(c, dict) else c)
print('== /collections/observations')
st, c = get('/collections/observations')
if isinstance(c, dict):
    pn = c.get('parameter_names') or {}
    print(st, 'parameters:', len(pn))
    print('  wind/pressure:', sorted(k for k in pn if any(w in k for w in ('wind', 'pressure', 'gust')))[:40])
    for k in ('license', 'licence', 'rights', 'attribution'):
        if k in c: print(' ', k, c[k])
    print('  links:', [(l.get('rel'), l.get('href')) for l in c.get('links', []) if l.get('rel') in ('license', 'licence', 'terms-of-service', 'describedby')])
else:
    print(st, c)

print('== locations, Adriatic bbox')
st, L = get('/collections/observations/locations', bbox='12.5,41.8,19.8,46.6')
feats = L.get('features', []) if isinstance(L, dict) else []
print(st, 'stations:', len(feats), '' if feats else L)
by = collections.Counter()
hr = []
for f in feats:
    p = f.get('properties', {}); g = f.get('geometry', {}).get('coordinates', [None, None])
    wid = f.get('id') or p.get('platform') or ''
    by[str(wid).split('-')[1] if str(wid).count('-') >= 2 else '?'] += 1
    if str(wid).startswith('0-191-') or str(wid).startswith('0-20000-0-14'): hr.append((wid, p.get('name'), g))
print('by WIGOS country code (191 = Croatia):', dict(by))
print('Croatian stations:', len(hr))
for x in sorted(hr, key=lambda x: -(x[2][1] or 0)): print('  ', x[0], x[1], x[2])
ex = next((f for f in feats if str(f.get('id', '')).startswith('0-20000-0-14')), feats[0] if feats else None)
if ex: print('example HR parameters:', [x for x in ex.get('properties', {}).get('parameter-name', []) if 'wind' in x or 'gust' in x])

now = dt.datetime.now(dt.timezone.utc)
win = (now - dt.timedelta(hours=3)).strftime('%Y-%m-%dT%H:%M:%SZ') + '/' + now.strftime('%Y-%m-%dT%H:%M:%SZ')
coast = [x for x in hr if x[2][0] and x[2][0] > 13.4 and x[2][1] < 45.6][:12] or hr[:6]
print('== latest data, up to 12 Croatian stations, last 3 h')
for wid, name, g in coast:
    st, d = get(f'/collections/observations/locations/{wid}', datetime=win)
    if not isinstance(d, dict): print(' ', name, st, str(d)[:200]); continue
    covs = d.get('coverages') or ([d] if d.get('type') == 'Coverage' else [])
    out = []
    for cv in covs:
        for k, r in (cv.get('ranges') or {}).items():
            if any(w in k for w in ('wind', 'gust', 'pressure')):
                t = (cv.get('domain', {}).get('axes', {}).get('t', {}).get('values') or ['?'])[-1]
                out.append(f'{k}={r.get("values", ["?"])[-1]} @{t}')
    print(' ', name, st, '|', '; '.join(out[:8]) or 'no wind/pressure in last 3 h')
    if covs and wid == coast[0][0]:
        print('   coverage metadata:', json.dumps({k: v for k, v in covs[0].items() if k not in ('ranges', 'domain')})[:700])


# ---------------- high-resolution models that may cover the Adriatic ----------------
def raw(url, n=1500):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA['User-Agent']}), timeout=60) as r:
            return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read()[:300].decode('utf-8', 'replace')
    except Exception as e:
        return None, repr(e)[:300]

print('== GeoSphere Austria C-LAEF 1 km (nwp-v2-1h-1km)')
for res in ('nwp-v2-1h-1km', 'nwp-v2-1h-2500m', 'ensemble-v2-1h-2500m'):
    st, t = raw(f'https://dataset.api.hub.geosphere.at/v1/grid/forecast/{res}/metadata')
    if st == 200:
        try:
            m = json.loads(t)
            print(' ', res, 'bbox', m.get('bbox') or m.get('bbox_outer'), 'crs', m.get('crs'), '| last', m.get('last_forecast_reftime') or m.get('end_time'),
                  '| step', m.get('forecast_length') or m.get('max_forecast_steps') or '', '| wind params',
                  [p.get('name') for p in m.get('parameters', []) if any(w in (p.get('name', '') + p.get('long_name', '')).lower() for w in ('wind', 'u10', 'v10', 'gust', 'ugust', 'vgust'))])
            print('   keys', sorted(m.keys()))
        except Exception as e:
            print(' ', res, 'parse', e, t[:300])
    else:
        print(' ', res, st, t[:200])
# point test: Split, Vis, Palagruža – does the 1 km model have data there?
for name, la, lo in (('Rijeka', 45.33, 14.44), ('Split', 43.51, 16.44), ('Vis', 43.06, 16.18), ('Palagruža', 42.39, 16.25)):
    st, t = raw(f'https://dataset.api.hub.geosphere.at/v1/timeseries/forecast/nwp-v2-1h-1km?parameters=u10m,v10m&lat_lon={la},{lo}&output_format=geojson')
    print(' ', name, st, t[:260].replace('\n', ' '))

print('== ARSO ALADIN-SI')
st, t = raw('https://meteo.arso.gov.si/uploads/meteo/help/sl/NumericniRezultatiGRIB.html', 6000)
import re, html as H
print(' help', st, re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', t)))[:2500])
st, t = raw('https://meteo.arso.gov.si/uploads/probase/www/model/data/', 6000)
print(' dir', st, re.findall(r'href="([^"?]+)"', t)[:60])
