# shortly before the start 2026: are there positions in the official feed, for whom and in what form
import json, urllib.request, time, datetime as dt, collections as C
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races/199/at/live/status'
N = {b['entry']: b['name'] for b in json.load(open('../../rsh/data/fleet.json'))['boats'] if b.get('entry')}
for k in range(3):
    try:
        r = urllib.request.urlopen(urllib.request.Request(B, headers=UA), timeout=20); j = json.loads(r.read()); P = [e for e in j if (e.get('position') or {}).get('latitude')]
        print(dt.datetime.utcnow().strftime('%H:%M:%S'), 'UTC | zapisa', len(j), '| s pozicijom', len(P), '| raceTime', dict(C.Counter(str(e.get('raceTime')) for e in j).most_common(3)), '| CORS', r.headers.get('access-control-allow-origin'), '| kes', r.headers.get('cache-control'), r.headers.get('age'))
        print('  raceStatus', dict(C.Counter(str((e.get('position') or {}).get('raceStatus')) for e in j)), 'showOnMap', dict(C.Counter(str(e.get('showOnMap')) for e in j)), 'raceId', dict(C.Counter(str(e.get('raceId')) for e in j)))
        if k == 0:
            print('  primjer', json.dumps(j[0])[:1500])
            for e in P[:200]: p = e['position']; print('   ', N.get(e['raceEntryId'], e['raceEntryId']), p['latitude'], p['longitude'], p.get('speedOverGround'), p.get('courseOverGround'), p.get('distanceToGo'), p.get('raceStatus'), p.get('gpsAt') or p.get('time') or p.get('timestamp'))
        if k == 0: print('  nemamo ih', [e['raceEntryId'] for e in j if e['raceEntryId'] not in N])
    except Exception as x: print('PAD', repr(x))
    if k < 2: time.sleep(25)
