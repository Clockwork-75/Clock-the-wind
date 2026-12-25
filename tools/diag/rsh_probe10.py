# what the official tracker sends before the start: 2025 as history, 2026 right now
import json, urllib.request, concurrent.futures as cf, collections, math, datetime
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races'
print(datetime.datetime.utcnow())
def get(u):
    err = ''
    for k in range(2):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=25); return json.load(r)
        except Exception as e: err = str(e)
    return {'err': err}
T = ['202512251800','202512260900','202512261100','202512261200','202512261230','202512261235','202512261240','202512261245','202512261250','202512261255','202512261300','202512261305','202512261310','202512261320','202512261330']
U = [('185', t) for t in T] + [('199', t) for t in ('live','202612250900','202612251800','202612252200','202612261230','202612261300')]
def one(x):
    r, t = x; return x, get(f'{B}/{r}/at/{t}/status')
with cf.ThreadPoolExecutor(6) as ex: R = list(ex.map(one, U))
for (r, t), j in R:
    if isinstance(j, dict): print(r, t, str(j)[:200]); continue
    P = [e for e in j if e.get('position')]; L = [e['position'] for e in P if e['position'].get('latitude')]
    print(r, t, 'n', len(j), 'position', len(P), 'latlon', len(L), 'status', dict(collections.Counter(p.get('raceStatus') for p in L)), 'raceTime', collections.Counter(e.get('raceTime') for e in j).most_common(2))
    if L:
        la = sorted(p['latitude'] for p in L); lo = sorted(p['longitude'] for p in L); so = sorted(float(p.get('speedOverGround') or 0) for p in L); n = len(L)
        print('   lat', la[0], la[n//2], la[-1], 'lon', lo[0], lo[n//2], lo[-1], 'sog', so[0], so[n//2], so[-1], 'razlicitih', len({(p['latitude'], p['longitude']) for p in L}))
for (r, t), j in R:
    if (r, t) in (('199','live'),('185','202512261250'),('185','202512261300')) and isinstance(j, list) and j:
        print('UZORAK', r, t, json.dumps(j[0])[:1500]); w = [e for e in j if (e.get('position') or {}).get('latitude')]
        if w: print('  s poz', json.dumps(w[0]['position'])[:1200])
j = dict(R).get(('185','202512261300')); ids = [e['raceEntryId'] for e in j if e.get('position')][:2] if isinstance(j, list) else []
for i in ids:
    for t in ('202512261250','202512261300','202512261330'):
        k = get(f'{B}/185/entries/{i}/track/at/{t}'); print('trag', i, t, len(k) if isinstance(k, list) else k, json.dumps(k[:3] if isinstance(k, list) else k)[:900])
for p in ('199', '199/at/live/status?x=1', '199/categories/1154/results/at/live', '199/entries/18897/track/at/live'): print(p, json.dumps(get(f'{B}/{p}'))[:900])
