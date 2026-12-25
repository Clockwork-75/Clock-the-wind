# Open Waters AIS: documentation and terms
import urllib.request, re, html
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}
def raw(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20).read().decode('utf8', 'replace')
    except Exception as e: return 'ERR ' + str(e)
def text(h): h = re.sub(r'(?s)<(script|style|svg).*?</\1>', ' ', h); h = re.sub(r'<(br|p|li|h\d|tr|div|pre)[^>]*>', '\n', h); return re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h))))
h = raw('https://openwaters.io/ais/'); L = sorted(set(re.findall(r'href="([^"#]+)"', h))); print([l for l in L if re.search('ais|api|term|doc|licen|priv', l)])
for u, n in (('https://openwaters.io/ais/', 3500), ('https://openwaters.io/ais/alternatives/aisstream/', 5000), ('https://openwaters.io/ais/docs/', 7000), ('https://openwaters.io/ais/api/', 7000), ('https://openwaters.io/ais/terms/', 4000), ('https://openwaters.io/terms/', 4000), ('https://openwaters.io/llms.txt', 4000)):
    print('\n#####', u); print(text(raw(u))[:n])
