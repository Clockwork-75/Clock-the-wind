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
print('==== BOM anonymous FTP')
try:
    F = ftplib.FTP('ftp.bom.gov.au', timeout=40); print(F.login()[:300])
    F.cwd('/anon/gen/fwo'); names = F.nlst(); print(len(names), [n for n in names if re.search(r'ID[NVT]60(920|910|801|901)', n)][:40])
    for x in ('IDN60920.xml', 'IDV60920.xml', 'IDT60920.xml'):
        buf = io.BytesIO(); F.retrbinary('RETR ' + x, buf.write); s = buf.getvalue().decode('utf8', 'replace'); print(x, len(s), 'stations', len(re.findall('<station ', s))); 
        if x == 'IDT60920.xml': print(s[:2600]); 
        open('/tmp/' + x, 'w').write(s)
    for d in ('/anon', '/anon/gen', '/anon2'):
        try: F.cwd(d); print(d, F.nlst()[:40])
        except Exception as e: print(d, e)
except Exception as e: print('FTP', repr(e))
