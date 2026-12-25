import urllib.request, json, re
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)'}
def g(u, t=50):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t) as r: return r.status, r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()[:200]
    except Exception as e: return None, repr(e)[:200].encode()
st, b = g('https://data.orc.org/public/WPub.dll'); h = b.decode('utf8', 'replace'); print(st, len(b), re.findall(r'(?:src|href)="([^"]+)"', h)[:40])
st, b = g('https://data.orc.org/public/WPub.dll?action=DownBoatRMS&CountryId=AUS&ext=json'); print(b.decode('utf8', 'replace')[-1100:])
for s in re.findall(r'src="([^"]+\.js)"', b.decode('utf8', 'replace')): st, j = g('https://data.orc.org/public/' + s); print('--', s, len(j), re.findall(r'["\'`]([^"\'`\s]*(?:WPub|api|\.dll|rms|json)[^"\'`\s]*)["\'`]', j.decode('utf8', 'replace'))[:40])
st, b = g('https://api.github.com/repos/jieter/orc-data/git/trees/master?recursive=1')
if st == 200: print([(x['path'], x.get('size')) for x in json.loads(b)['tree'] if x['type'] == 'blob' and (x.get('size', 0) > 100000 or 'AUS' in x['path'])][:60])
else: print(st, b)
