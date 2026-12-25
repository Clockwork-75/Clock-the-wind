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
print('==== bathymetry / coast')
for u in ('https://coastwatch.pfeg.noaa.gov/erddap/griddap/GEBCO_2020.das', 'https://coastwatch.pfeg.noaa.gov/erddap/search/index.json?searchFor=gebco', 'https://www.ngdc.noaa.gov/thredds/catalog/global/ETOPO2022/15s/catalog.html',
          'https://services.ga.gov.au/gis/services/AusBathyTopo_250m_2024/MapServer/WCSServer?service=WCS&request=GetCapabilities', 'https://services.ga.gov.au/gis/rest/services?f=json', 'https://warehouse.ausseabed.gov.au/geoserver/wcs?service=WCS&version=2.0.1&request=GetCapabilities', 'https://files.ausseabed.gov.au/',
          'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/8/234/157.png', 'https://overpass-api.de/api/status', 'https://osmdata.openstreetmap.de/data/land-polygons.html'):
    st, b = g(u); print(st, len(b), u[:95], '|', re.sub(r'\s+', ' ', b[:260].decode('utf8', 'replace')))
