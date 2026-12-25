# every track of the 100-footers since 2014, with the wind of those days (ECMWF analysis 9 km, ERA5) at the boat
import json, urllib.request, datetime as dt, zlib, base64, concurrent.futures as cf, re, time
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races/'
def get(u, n=4, w=3):
    err = ''
    for k in range(n):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40))
        except Exception as e: err = str(e); time.sleep(w * (k + 1) if '429' in err else 1)
    return {'err': err}
WANT = re.compile(r'comanche|lawconnect|law ?connect|infotrack|wild ?oats xi|palm beach|wild thing|stefan racing|black jack|scallywag|perpetual loyal|loyal|ragamuffin 100|celestial|urm|moneypenny|naval group|ichi ban|alive|willow|whisper|no limit', re.I)
def race(i):
    r = get(f'{B}{i}', 2); e = get(f'{B}{i}/entries', 2)
    if not isinstance(e, list) or 'err' in r: return None
    s = dt.datetime.fromisoformat(r['startDateUtc'])
    if s.year < 2016 or s > dt.datetime.utcnow(): return None
    off = dt.datetime.fromisoformat(r['startDateTime']) - s; q = [x for x in e if WANT.search(x['name'])]
    at = (dt.datetime.fromisoformat(r['startDateTime']) + dt.timedelta(days=4)).strftime('%Y%m%d%H%M'); o = []
    res = get(f"{B}{i}/categories/{r['categories'][0]['id']}/results/at/{at}", 2) if r.get('categories') else []
    sail = {x['raceEntryId']: x.get('sailNumber') for x in res} if isinstance(res, list) else {}
    for x in q:
        t = get(f"{B}{i}/entries/{x['raceEntryId']}/track/at/{at}", 2)
        if not isinstance(t, list) or len(t) < 12: continue
        p = []
        for k, z in enumerate(t):
            if z.get('latitude') and not z.get('isFinished'): p.append([k, round(z['latitude'], 4), round(z['longitude'], 4), float(z['speedOverGround'] or 0), int(float(z['courseOverGround'] or 0))])
        o.append({'n': x['name'], 's': sail.get(x['raceEntryId']), 'p': p})
    return {'id': i, 'name': r.get('name') or r.get('raceName'), 'start': r['startDateUtc'], 'nm': (t[0].get('distanceToGo') if q and isinstance(t, list) and t else None), 'boats': o}
with cf.ThreadPoolExecutor(8) as ex: R = [x for x in ex.map(race, range(106, 206)) if x and x['boats']]
for x in R: print(x['id'], x['name'], x['start'][:10], x['nm'], [(b['n'], b['s'], len(b['p'])) for b in x['boats']])
z = base64.b85encode(zlib.compress(json.dumps(R, separators=(',', ':')).encode(), 9)).decode(); print('LEN', len(z)); [print('@@' + z[i:i + 4000]) for i in range(0, len(z), 4000)]
