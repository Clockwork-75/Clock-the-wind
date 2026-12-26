# how old the official positions are: the live status and the 10-minute snapshots, every 20 s; the track; names by entry
import json, urllib.request, time, datetime as D
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races/199/'; W = {19336: 'Loyal', 19360: 'InfoTrack', 18897: 'Palm Beach XI'}
def get(u):
    try: r = urllib.request.urlopen(urllib.request.Request(B + u, headers=UA), timeout=15); return json.loads(r.read()), dict(r.headers)
    except Exception as e: return repr(e)[:120], {}
now = lambda: time.strftime('%H:%M:%S', time.gmtime())
def show(j): return [(W[x['raceEntryId']], x['raceTime'][11:], x['position']['latitude'], x['position']['longitude'], x['position']['speedOverGround'], round(x['position']['distanceToGo'], 2)) for x in j if x['raceEntryId'] in W] if isinstance(j, list) else j
for i in range(4):
    j, h = get('at/live/status'); print(now(), 'live', show(j), {k: v for k, v in h.items() if k.lower() in ('date', 'age', 'cache-control', 'last-modified', 'expires', 'x-cache')})
    if i < 3: time.sleep(15)
L = D.datetime.utcnow() + D.timedelta(hours=11)
for m in range(0, 50, 10):
    q = L - D.timedelta(minutes=m); s = q.strftime('%Y%m%d%H') + '%02d' % (q.minute // 10 * 10); print('snimka', s, show(get('at/%s/status' % s)[0]))
for e in W: t = get('entries/%s/track/at/live' % e)[0]; print('trag', W[e], len(t), [(p.get('raceTime') or p.get('positionTime') or p.get('time'), p['latitude'], p['longitude'], p['speedOverGround'], p['distanceToGo']) for p in t[-3:]] if isinstance(t, list) else t, sorted(t[-1]) if isinstance(t, list) and e == 19360 else '')
for u in ('entries', '', 'categories/1154/entries'): j = get(u)[0]; print(u or 'utrka', json.dumps([x for x in j if any(n in json.dumps(x) for n in ('InfoTrack', 'Tribe', 'Palm Beach'))][:4] if isinstance(j, list) else j)[:900])
