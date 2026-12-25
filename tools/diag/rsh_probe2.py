import ftplib, io, re
F = ftplib.FTP('ftp.bom.gov.au', timeout=25); F.login()
def ls(d):
    try: F.cwd(d); n = F.nlst(); print(d, len(n), n[:60]); return n
    except Exception as e: print(d, e); return []
b = io.BytesIO(); F.retrbinary('RETR /anon/gen/README', b.write); print(b.getvalue().decode('latin1')[:3500])
for d in ('/anon/gen/nwp', '/anon/home', '/anon/pub', '/anon/sample', '/anon/sample/catalogue', '/anon2/home'):
    for x in ls(d)[:12]:
        if '.' not in x: ls(d + '/' + x)
for x in ('IDN60920.xml', 'IDV60920.xml', 'IDT60920.xml'):
    b = io.BytesIO(); F.retrbinary('RETR /anon/gen/fwo/' + x, b.write); s = b.getvalue().decode('utf8')
    for m in re.finditer(r'<station ([^>]+)>(.*?)</station>', s, re.S):
        a = dict(re.findall(r'([a-z-]+)="([^"]*)"', m.group(1))); la, lo = float(a['lat']), float(a['lon']); e = dict((t, v) for t, v in re.findall(r'type="([a-z_-]+)">([^<]*)<', m.group(2))); tm = re.search(r'time-utc="([^"]+)"', m.group(2))
        if lo > 146.2 and -44.5 < la < -33.4 and 'wind_spd' in e: print('ST', a.get('wmo-id'), '|', a.get('stn-name'), '|', la, lo, a.get('stn-height'), '|', tm and tm.group(1)[11:16], e.get('wind_dir_deg'), e.get('wind_spd'), e.get('wind_gust_spd') or e.get('gust_kmh'), e.get('msl_pres'))
