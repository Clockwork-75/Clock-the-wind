import urllib.request, re
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)'}
def g(url, n=None, t=20):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t) as r: return r.status, r.read(n) if n else r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()[:200]
    except Exception as e: return None, repr(e)[:200].encode()
R = 'https://www.rolexsydneyhobart.com'
for yr in (2026, 2025):
    st, b = g(f'{R}/race/{yr}/tracker/'); h = b.decode('utf8', 'replace')
    print('==', yr, st, [m for m in re.findall(r'<[a-z-]+[^>]*(?:id|class)="[^"]*(?:racker|map)[^"]*"[^>]*>', h)][:12])
    for m in re.finditer(r'(?i)(kml|geojson|\.json|trackerUrl|apiUrl|dataUrl|feed|cycaracing\.com[^"\' ]*)', h):
        s = h[max(0, m.start() - 90):m.end() + 130].replace('\n', ' ')
        if 'favicon' not in s and 'media/' not in s: print('   ', s[:220])
    for s in sorted(set(re.findall(r'"(/_astro/index\.astro[^"]+\.js)"', h))):
        t = g(R + s)[1].decode('utf8', 'replace'); print('  JS', s, len(t))
        seen = set()
        for m in re.finditer(r'fetch\(|XMLHttpRequest|axios|\.json|EventSource|WebSocket|/race/|yacht-tracker|positions|timepoint', t):
            k = m.start() // 300
            if k in seen: continue
            seen.add(k); print('    @', m.start(), t[max(0, m.start() - 160):m.end() + 260].replace('\n', ' '))
# 3
