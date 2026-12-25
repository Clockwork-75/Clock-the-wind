"""What is openly available for Sydney–Hobart: ACCESS-C on NCI THREDDS, Open-Meteo open data on S3, BOM anonymous FTP, bathymetry."""
import urllib.request, re, io, sys, ftplib, json, time
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)'}
def g(url, n=None, t=40):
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
print('==== Open-Meteo S3')
B = 'https://openmeteo.s3.amazonaws.com/'
st, b = g(B + '?list-type=2&prefix=data_spatial/&delimiter=/'); t = b.decode('utf8', 'replace'); mods = re.findall(r'<Prefix>data_spatial/([^<]+)/</Prefix>', t); print(st, mods)
for m in ('bom_access_global', 'ecmwf_ifs', 'ecmwf_ifs025', 'dwd_icon', 'ncep_gfs013', 'ncep_gfs025', 'ukmo_global_deterministic_10km', 'meteofrance_arpege_world025', 'meteofrance_currents', 'meteofrance_wave', 'cma_grapes_global', 'gem_global', 'ncep_aigfs025', 'ecmwf_aifs025_single', 'italia_meteo_arpae_icon_2i', 'ecmwf_wam', 'ncep_gfswave016'):
    for f in ('latest.json', 'in-progress.json'):
        st, b = g(B + f'data_spatial/{m}/{f}'); print(m, f, st, len(b), b[:420].decode('utf8', 'replace') if st == 200 and f == 'latest.json' else '')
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
print('==== bathymetry / coast')
for u in ('https://coastwatch.pfeg.noaa.gov/erddap/griddap/GEBCO_2020.das', 'https://coastwatch.pfeg.noaa.gov/erddap/search/index.json?searchFor=gebco', 'https://www.ngdc.noaa.gov/thredds/catalog/global/ETOPO2022/15s/catalog.html',
          'https://services.ga.gov.au/gis/services/AusBathyTopo_250m_2024/MapServer/WCSServer?service=WCS&request=GetCapabilities', 'https://services.ga.gov.au/gis/rest/services?f=json', 'https://warehouse.ausseabed.gov.au/geoserver/wcs?service=WCS&version=2.0.1&request=GetCapabilities', 'https://files.ausseabed.gov.au/',
          'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/8/234/157.png', 'https://overpass-api.de/api/status', 'https://osmdata.openstreetmap.de/data/land-polygons.html'):
    st, b = g(u); print(st, len(b), u[:95], '|', re.sub(r'\s+', ' ', b[:260].decode('utf8', 'replace')))
