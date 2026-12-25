"""Race side: official tracker / KML / notice board / course page, robots + terms; ORC public certificates of Australian boats."""
import urllib.request, re, json, time
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)'}
def g(url, n=None, t=40):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t) as r: return r.status, r.read(n) if n else r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()[:200]
    except Exception as e: return None, repr(e)[:200].encode()
txt = lambda b: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'(?s)<(script|style).*?</\1>', ' ', b.decode('utf8', 'replace'))))
R = 'https://www.rolexsydneyhobart.com'
print('== robots', g(R + '/robots.txt'))
for p in ('/race/2026/tracker/', '/race/2026/tracker/faq', '/tracker'):
    st, b = g(R + p); h = b.decode('utf8', 'replace'); print('==', p, st, len(b)); print(txt(b)[:1800])
    print('  links', sorted(set(re.findall(r'(?:src|href)="([^"]*(?:track|kml|yb|map|json)[^"]*)"', h)))[:30]); print('  iframes', re.findall(r'<iframe[^>]+>', h)[:5]); print('  data', re.findall(r'data-[a-z-]*(?:url|src|feed|key)[a-z-]*="[^"]+"', h)[:10])
for p in ('/about-the-race/course/', '/competitor-hub/official-notice-board/', '/terms-and-conditions/', '/terms/', '/race/2026/yachts/', '/standings/', '/race/2026/standings/'):
    st, b = g(R + p); h = b.decode('utf8', 'replace'); print('==', p, st, len(b)); print(txt(b)[:1500])
    if 'notice' in p: print('  pdf', re.findall(r'href="([^"]+\.pdf[^"]*)"[^>]*>([^<]*)', h)[:40])
    if 'yachts' in p: print('  yachts', len(set(re.findall(r'/race/2026/yachts/([a-z0-9-]+)/', h))), sorted(set(re.findall(r'/race/2026/yachts/([a-z0-9-]+)/', h)))[:130])
    if 'terms' in p: i = txt(b).lower().find('reproduc'); print('  ...', txt(b)[max(0, i - 600):i + 900])
