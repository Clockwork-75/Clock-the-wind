# after the start 2026: positions, results by category, a track, and the simulation of the fleet
import json, urllib.request, time, collections as C, concurrent.futures as cf
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races/199/'; G = 'https://raw.githubusercontent.com/Clockwork-75/Clock-the-wind/'
N = {b['entry']: b['name'] for b in json.load(open('../../rsh/data/fleet.json'))['boats'] if b.get('entry')}
def get(u):
    try: r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20); return json.loads(r.read())
    except Exception as e: return {'PAD': repr(e)[:200]}
with cf.ThreadPoolExecutor(6) as ex: st, irc, lh, fl, ob, ix = ex.map(get, [B + 'at/live/status', B + 'categories/1155/results/at/live', B + 'categories/1154/results/at/live', G + 'rsh-flota/fleet.json', G + 'obs-rsh/obs.json', G + 'rsh-data/models/index.json'])
print('sada', time.strftime('%H:%M:%S', time.gmtime()), 'UTC')
P = [e for e in st if (e.get('position') or {}).get('latitude')] if isinstance(st, list) else print(st) or []
print('zapisa', len(st), 's pozicijom', len(P), 'raceTime', C.Counter(e.get('raceTime') for e in st).most_common(3), 'status', C.Counter(str((e.get('position') or {}).get('raceStatus')) for e in st), 'raceId', C.Counter(e.get('raceId') for e in st)); print('nema u feedu', [n for e, n in N.items() if e not in {x['raceEntryId'] for x in P}], 'nema kod nas', [e['raceEntryId'] for e in P if e['raceEntryId'] not in N])
for e in sorted(P, key=lambda e: e['position'].get('distanceToGo') or 9e9)[:12]: p = e['position']; print('  ', N.get(e['raceEntryId'], e['raceEntryId']), p['latitude'], p['longitude'], p['speedOverGround'], p['courseOverGround'], 'DTG', p['distanceToGo'], p['raceStatus'], [(c['name'], c['catPlace']) for c in e['categories'] if c['name'] in ('Line Honours', 'IRC')])
print('odustali/zavrsili', [(N.get(e['raceEntryId']), e['position']['raceStatus']) for e in P if e['position'].get('isRetired') or e['position'].get('isFinished')])
if P: print('primjer', json.dumps(P[0])[:1300])
for n, r in (('IRC 1155', irc), ('LH 1154', lh)): print(n, len(r), json.dumps(r[0])[:700] if isinstance(r, list) and r else r)
if P: t = get(B + 'entries/%s/track/at/live' % P[0]['raceEntryId']); print('trag', len(t), json.dumps(t[-2:])[:600] if isinstance(t, list) else t)
print('FLOTA', {k: (v if not isinstance(v, (list, dict)) else type(v).__name__ + str(len(v))) for k, v in fl.items()}, json.dumps(fl)[:500]); n = time.time()
print('mjerenja min', round((n - ob.get('created', 0)) / 60), 'prognoza min', round((n - ix.get('created', 0) / 1000) / 60), [(m['id'], m.get('run') and time.strftime('%d. %Hh', time.gmtime(m['run'] / 1000))) for m in ix.get('models', [])])
