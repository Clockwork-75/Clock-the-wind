import urllib.request, re, json, sys, subprocess, io
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)'}
def g(url, n=None, t=30):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t) as r: return r.status, r.read(n) if n else r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()[:200]
    except Exception as e: return None, repr(e)[:200].encode()
def main(b):
    h = b.decode('utf8', 'replace'); i = h.find('<main'); h = h[i:h.find('</main>')] if i > 0 else h
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'(?s)<(script|style).*?</\1>', ' ', h)))
R = 'https://www.rolexsydneyhobart.com'
st, b = g(R + '/race/2026/tracker/'); h = b.decode('utf8', 'replace')
print('== tracker main:', main(b)[:900]); i = h.find('<main'); print(h[i:i + 2500])
S = sorted(set(re.findall(r'(?:src|component-url|renderer-url|href)="([^"]+\.js[^"]*)"', h))); print('scripts', S)
print('props', [p[:600] for p in re.findall(r'props="([^"]+)"', h)][:5])
seen = set()
for s in S:
    u = s if s.startswith('http') else R + s
    st, j = g(u); t = j.decode('utf8', 'replace'); 
    hits = set(re.findall(r'https?://[^\s"\'`<>\\)]+', t)) | set(x for x in re.findall(r'["\'`](/[a-zA-Z0-9_./${}-]*(?:track|kml|json|api|position|data)[a-zA-Z0-9_./${}?=&-]*)["\'`]', t))
    hits = [x for x in hits if not re.search(r'w3\.org|reactjs|github|mozilla|google|facebook', x)]
    print('--', u[-70:], len(t), hits[:25])
    for q in set(re.findall(r'["\'`]\.?/?([A-Za-z0-9_.-]*(?:rack|ap)[A-Za-z0-9_.-]*\.js)["\'`]', t)): print('     import', q)
print('== FAQ', main(g(R + '/race/2026/tracker/faq')[1])[:5000])
print('== course', main(g(R + '/about-the-race/course/')[1])[:3000])
st, b = g(R + '/race/2026/yachts/min-river-dh/'); print('== yacht', main(b)[:1500])
