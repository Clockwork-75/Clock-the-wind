# which races the public tracker still keeps, and which of the 100-footers sailed them
import json, urllib.request, concurrent.futures as cf, re
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races'
def get(u, n=2):
    err = ''
    for k in range(n):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20))
        except Exception as e: err = str(e)
    return {'err': err}
for u in (B, B + '/', B + '/185', B + '/199', B + '/185/categories', B + '/185/entries', 'https://feeds.cycaracing.com/v2/'): print(u, json.dumps(get(u))[:700])
def one(i):
    r = get(f'{B}/{i}', 1); e = get(f'{B}/{i}/entries', 1); s = json.dumps(e); return i, r, e, s
with cf.ThreadPoolExecutor(12) as ex:
    for i, r, e, s in ex.map(one, range(1, 206)):
        n = len(e) if isinstance(e, list) else 0
        hit = [x for x in ('CAY007', 'SYD1000', 'AUS1001', 'AUS10001', '525100', 'HKG2276', 'AUS100"', 'Comanche', 'LawConnect', 'InfoTrack', 'Wild Oats', 'Wild Thing', 'Palm Beach', 'Black Jack', 'Scallywag') if x in s]
        if not (isinstance(r, dict) and 'err' in r) or n: print(i, n, {k: r[k] for k in r if re.search('name|start|date', k, re.I)} if isinstance(r, dict) else str(r)[:150], hit)
