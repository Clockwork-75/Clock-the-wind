import urllib.request, re
B = 'https://warehouse.ausseabed.gov.au/geoserver/wcs?service=WCS&version=2.0.1&request='
def g(u, t=60):
    try: r = urllib.request.urlopen(u, timeout=t); return r.status, r.headers.get('Content-Type'), r.read()
    except urllib.error.HTTPError as e: return e.code, '', e.read()[:500]
    except Exception as e: return None, '', repr(e).encode()
ids = re.findall(r'<wcs:CoverageId>([^<]+)</wcs:CoverageId>', g(B + 'GetCapabilities')[2].decode()); A = [i for i in ids if re.search('250m_202|Bass_Strait|MSL|cog', i)]; print(len(ids), A[:30], [i for i in ids if not i.endswith(('_HS', '_OV'))][:40])
for i in ('ausseabed__AusBathyTopo__Australia__Bathymetry__250m_2026_OV',): print(g(B + 'DescribeCoverage&coverageId=' + i)[2].decode()[:3000])
for u in ('https://ausseabed-public-warehouse-bathymetry.s3.ap-southeast-2.amazonaws.com/?list-type=2&max-keys=20&prefix=L3/', 'https://ausseabed-public-warehouse-bathymetry.s3.ap-southeast-2.amazonaws.com/?list-type=2&max-keys=5', 'https://www.ngdc.noaa.gov/thredds/fileServer/global/ETOPO2022/15s/15s_surface_elev_netcdf/ETOPO_2022_v1_15s_S30E150_surface.nc', 'https://files.ausseabed.gov.au/survey/Australian%20Bathymetry%20and%20Topography%202024%20250m.zip'):
    try:
        q = urllib.request.urlopen(urllib.request.Request(u, method='HEAD' if u.endswith(('nc', 'zip')) else 'GET'), timeout=30); print(q.status, q.headers.get('Content-Length'), u[-70:], '' if u.endswith(('nc', 'zip')) else re.findall(r'<Key>([^<]+)', q.read().decode())[:20])
    except Exception as e: print(repr(e)[:150], u[-70:])
