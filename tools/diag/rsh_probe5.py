"""What is openly available for Sydney–Hobart: ACCESS-C on NCI THREDDS, Open-Meteo open data on S3, BOM anonymous FTP, bathymetry."""
import urllib.request, re, io, sys, ftplib, json, time
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)'}
def g(url, n=None, t=12):
    s = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t) as r:
            b = r.read(n) if n else r.read(); return r.status, b
    except urllib.error.HTTPError as e: return e.code, e.read()[:200]
    except Exception as e: return None, repr(e)[:200].encode()
print('==== NCI THREDDS (BOM ACCESS)')
for h in ('https://thredds.nci.org.au', 'https://dapds00.nci.org.au'):
    for p in ('/thredds/catalog/wr45/catalog.html', '/thredds/catalog/wr45/ops_aps3/catalog.html', '/thredds/catalog/wr45/ops_aps4/catalog.html', '/thredds/catalog/wr45/ops_aps3/access-vt/1/catalog.html', '/thredds/catalog/catalogs/wr45/catalog.html'):
        st, b = g(h + p); t = b.decode('utf8', 'replace')
        print(h[8:22], p, st, len(b), re.findall(r"<tt>([^<]+)</tt>", t)[:14] if st == 200 else t[:120].replace('\n', ' '))
