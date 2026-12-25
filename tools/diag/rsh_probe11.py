# 2026: boats in the live feed against our list; how the official page treats the time before the start
import json, urllib.request, re, concurrent.futures as cf
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races'
def raw(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20).read().decode('utf8', 'replace')
    except Exception as e: return 'ERR ' + str(e)
F = [b for b in json.load(open('../../rsh/data/fleet.json'))['boats'] if b.get('entry')]
j = json.loads(raw(f'{B}/199/at/live/status')); ids = {e['raceEntryId'] for e in j}; our = {b['entry']: b['name'] for b in F}
print('feed', len(ids), 'nasih', len(our), '\nnema u feedu:', sorted((n, e) for e, n in our.items() if e not in ids), '\nnema kod nas:', [e for e in ids if e not in our], '\nshowOnMap', sum(bool(e.get('showOnMap')) for e in j))
r = raw(f'{B}/199/entries'); print('entries', r[:1200])
try:
    E = json.loads(r); print('prijava', len(E)); print([(e.get('raceEntryId') or e.get('id'), e.get('nameRace') or e.get('name'), e.get('status')) for e in E if (e.get('raceEntryId') or e.get('id')) not in ids][:40])
except Exception as e: print('E', e)
for page in ('https://rolexsydneyhobart.com/tracker/', 'https://www.rolexsydneyhobart.com/tracker/', 'https://rolexsydneyhobart.com/standings/', 'https://tracker.cycaracing.com/'):
    h = raw(page); S = [urllib.request.urljoin(page, s) for s in re.findall(r'<script[^>]+src="([^"]+)"', h)]; print('##', page, len(h), h[:60].replace('\n', ' '), len(S))
    S = [s for s in S if re.search(r'cyca|hobart|track|map|main|app|bundle', s, re.I)][:12]
    with cf.ThreadPoolExecutor(6) as ex:
        for s, t in zip(S, ex.map(raw, S)):
            hit = [m for m in re.finditer(r'showOnMap|Pre-race|isRunning|at/live|preRace|pre-race', t)]
            if hit: print('  ', s[:140], len(t), len(hit)); [print('      ', t[max(0, m.start()-160):m.end()+200].replace('\n', ' ')) for m in hit[:9]]
