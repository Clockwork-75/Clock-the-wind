# the order of the leaders in every official snapshot since the start, when each was published, and the names
import json, urllib.request, time, concurrent.futures as cf, datetime as D
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races/199/'; W = {19336: 'Loyal', 19360: 'Info', 18897: 'Palm'}
def get(u):
    try: r = urllib.request.urlopen(urllib.request.Request(B + u, headers=UA), timeout=15); return json.loads(r.read()), r.headers.get('Last-Modified', '')[17:25]
    except Exception as e: return repr(e)[:80], ''
print('sada', time.strftime('%H:%M:%S', time.gmtime())); s0 = D.datetime(2026, 12, 26, 13, 0); n = int((time.time() - 1798250400) // 600) + 1; T = [(s0 + D.timedelta(minutes=10 * i)) for i in range(n)]
with cf.ThreadPoolExecutor(4) as ex: R = list(ex.map(lambda t: get('at/%s/status' % t.strftime('%Y%m%d%H%M')), T))
for t, (j, m) in zip(T, R):
    if not isinstance(j, list): print(t.strftime('%H:%M'), j); continue
    x = {W[e['raceEntryId']]: e for e in j if e['raceEntryId'] in W}; pl = lambda e: next((c['catPlace'] for c in e['categories'] if c['name'] == 'Line Honours'), None)
    print((t - D.timedelta(hours=10)).strftime('%H:%M'), 'CET objavljeno', m, 'UTC', ' '.join('%s %s. %.1f/%s' % (k, pl(x[k]), x[k]['position']['distanceToGo'], x[k]['position']['speedOverGround']) for k in ('Palm', 'Loyal', 'Info') if k in x))
N = {b['entry']: b['name'] for b in json.load(open('../../rsh/data/fleet.json'))['boats'] if b.get('entry')}; E = get('entries')[0]
print('IMENA', [(N.get(e['raceEntryId']), e['name']) for e in E if (N.get(e['raceEntryId']) or '').lower().replace(' ', '') != e['name'].lower().replace(' (dh)', '').replace(' ', '')])
