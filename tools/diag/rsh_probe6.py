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
print('==== Open-Meteo S3')
B = 'https://openmeteo.s3.amazonaws.com/'
st, b = g(B + '?list-type=2&prefix=data_spatial/&delimiter=/'); t = b.decode('utf8', 'replace'); mods = re.findall(r'<Prefix>data_spatial/([^<]+)/</Prefix>', t); print(st, mods)
for m in ('bom_access_global', 'ecmwf_ifs', 'ecmwf_ifs025', 'dwd_icon', 'ncep_gfs013', 'ncep_gfs025', 'ukmo_global_deterministic_10km', 'meteofrance_arpege_world025', 'meteofrance_currents', 'meteofrance_wave', 'cma_grapes_global', 'gem_global', 'ncep_aigfs025', 'ecmwf_aifs025_single', 'italia_meteo_arpae_icon_2i', 'ecmwf_wam', 'ncep_gfswave016'):
    for f in ('latest.json', 'in-progress.json'):
        st, b = g(B + f'data_spatial/{m}/{f}'); print(m, f, st, len(b), b[:420].decode('utf8', 'replace') if st == 200 and f == 'latest.json' else '')
