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
    if str(wid).startswith('0-191-'): hr.append((wid, p.get('name'), g))
print('by WIGOS country code (191 = Croatia):', dict(by))
print('Croatian stations:', len(hr))
for x in sorted(hr, key=lambda x: -(x[2][1] or 0)): print('  ', x[0], x[1], x[2])
if feats: print('example properties:', json.dumps(feats[0].get('properties', {}))[:600])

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
