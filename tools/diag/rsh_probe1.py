import urllib.request, re, json
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)', 'Origin': 'https://clockwork-75.github.io'}
def g(url, n=None, t=20):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t) as r: return r.status, r.read(n) if n else r.read(), dict(r.headers)
    except urllib.error.HTTPError as e: return e.code, e.read()[:200], dict(e.headers)
    except Exception as e: return None, repr(e)[:200].encode(), {}
R = 'https://www.rolexsydneyhobart.com'
h = g(R + '/race/2026/tracker/')[1].decode(); s = re.findall(r'"(/_astro/index\.astro[^"]+\.js)"', h)[0]; t = g(R + s)[1].decode()
imp = re.search(r"import \{[^}]*feedsV2Urls[^}]*\} from '\./([^']+)'", t).group(1); j = g(R + '/_astro/' + imp)[1].decode(); i = j.find('rhumbline'); print(imp, j[max(0, i - 2500):i + 1800])
print('HOST robots', g('https://feeds.cycaracing.com/robots.txt')[:2])
open('/tmp/feedjs', 'w').write(j)
