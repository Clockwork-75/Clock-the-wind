# Open Waters AIS: rules for clients, and what it sees in Sydney Harbour now
import urllib.request, json, time, collections, re
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)', 'Accept': 'text/markdown'}
def raw(u, h={}):
    try: r = urllib.request.urlopen(urllib.request.Request(u, headers={**UA, **h}), timeout=20); return r.status, dict(r.headers), r.read().decode('utf8', 'replace')
    except urllib.error.HTTPError as e: return e.code, dict(e.headers), e.read().decode('utf8', 'replace')[:600]
    except Exception as e: return 0, {}, str(e)
for u, n in (('https://openwaters.io/terms/user-agent/', 3500), ('https://openwaters.io/api/ais/', 12000), ('https://openwaters.io/ais/faq/license/', 3000)): print('\n#####', u); print(raw(u)[2][:n])
U = 'https://ais.openwaters.io/v1/vessels?bbox=-33.95,151.10,-33.70,151.45'
s, h, t = raw(U, {'Accept': 'application/json'}); print('\n##### SYDNEY', s, {k: v for k, v in h.items() if re.search('allow|cache|limit|vary|type', k, re.I)}, len(t)); print(t[:1500])
try:
    F = json.loads(t)['features']; P = [f['properties'] for f in F]; print(len(F), collections.Counter(str(p.get('source')) for p in P), collections.Counter(str(p.get('shipType') or p.get('type') or p.get('ship_type')) for p in P))
    fl = {re.sub(r'[^A-Z0-9]', '', b['name'].upper()): b['name'] for b in json.load(open('../../rsh/data/fleet.json'))['boats']}
    for f in F: print(json.dumps(f)[:330])
except Exception as e: print('E', e)
