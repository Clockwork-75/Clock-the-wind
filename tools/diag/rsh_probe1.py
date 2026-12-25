import urllib.request, json
def g(url, t=20):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'ClockTheRSH/1.0 (non-commercial)', 'Origin': 'https://clockwork-75.github.io'}), timeout=t) as r: return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e: return e.code, e.read()[:200], dict(e.headers)
    except Exception as e: return None, repr(e)[:200].encode(), {}
B = 'https://feeds.cycaracing.com/v2/races/'
for r in (185, 199):
    for p in ('', '/entries', '/at/live/status', '/at/202512270600/status', '/at/live/leaders', '/at/live/summary', '/course/rhumbline', '/course/finish-markers', '/at/live/approaching-finish'):
        st, b, h = g(B + str(r) + p); 
        try: j = json.loads(b)
        except Exception: j = None
        n = len(j) if isinstance(j, list) else ''
        print('##', r, p, st, len(b), n, '| CORS', h.get('Access-Control-Allow-Origin') or h.get('access-control-allow-origin'), '| cache', h.get('Cache-Control'), '|', b[:900 if r == 185 or 'entries' in p or p == '' else 420].decode('utf8', 'replace'))
st, b, h = g(B + '199/entries')
if st == 200:
    for e in json.loads(b): print('E', json.dumps({k: v for k, v in e.items() if not isinstance(v, (dict, list)) and k.lower() not in ('description', 'imageurl')})[:420])
