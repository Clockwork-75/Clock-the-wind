"""Probe (CI): which automatic stations DHMZ itself publishes (new METMONIC network) and in what form."""
import re, urllib.request, concurrent.futures as F
UA = {'User-Agent': 'Mozilla/5.0 (ClockTheWind sailing app; github actions)'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=25) as r: return r.status, r.read()
    except Exception as e: return repr(e)[:90], b''
U = ['https://meteo.hr/', 'https://meteo.hr/podaci.php?section=podaci_mjerenja&param=amp', 'https://meteo.hr/podaci.php?section=podaci_mjerenja', 'https://meteo.hr/podaci.php?section=podaci_vrijeme&param=amp',
     'https://meteo.hr/podaci.php?section=podaci_vrijeme&param=hrvatska1_n', 'https://meteo.hr/proizvodi.php?section=podaci&param=xml_korisnici', 'https://vrijeme.hr/hrvatska1_n.xml', 'https://vrijeme.hr/hrvatska_n.xml', 'https://vrijeme.hr/amp/']
links = set()
for u, (st, b) in zip(U, F.ThreadPoolExecutor(8).map(get, U)):
    t = b.decode('utf-8', 'replace'); print('==', u, st, len(b), 'Silba' in t, 'Karlobag' in t, 'Savudrija' in t, 'METMONIC' in t.upper())
    for m in list(re.finditer('Silba|METMONIC|Savudrija', t, re.I))[:4]: print('   ', t[max(0, m.start() - 200):m.start() + 250].replace('\n', ' '))
    links |= {x for x in re.findall(r'(?:href|src)="([^"]+)"', t) if re.search(r'param=|\.json|\.xml|amp|metmonic|geoserver|postaj', x, re.I)}
print(len(links)); print('\n'.join(sorted(links))[:9000])
