import urllib.request, re, json
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)'}
def g(url, n=None, t=30):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t) as r: return r.status, r.read(n) if n else r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()[:300]
    except Exception as e: return None, repr(e)[:200].encode()
B = 'https://openmeteo.s3.amazonaws.com/'
t = g(B + '?list-type=2&prefix=data_spatial/&delimiter=/')[1].decode(); print(re.findall(r'<Prefix>data_spatial/([^<]+)/</Prefix>', t))
t = g(B + '?list-type=2&prefix=data/&delimiter=/')[1].decode(); print([x for x in re.findall(r'<Prefix>data/([^<]+)/</Prefix>', t) if re.search('bom|access|ukmo|icon|ecmwf|gfs|mf_', x)])
for m in ('ecmwf_ifs', 'dwd_icon_global_native', 'ukmo_global_deterministic_10km', 'ncep_gfs013', 'ncep_gfs025', 'meteofrance_currents', 'meteofrance_wave', 'cma_grapes_global'):
    j = json.loads(g(B + f'data_spatial/{m}/latest.json')[1]); v = j.get('variables', []); vt = j.get('valid_times', [])
    print(m, j.get('reference_time'), len(vt), vt[:2], vt[-1:], [x for x in v if re.search('10m|gust|pressure_msl|current|wave_|swell_wave_h', x)], [k for k in j])
    p = f"data_spatial/{m}/" + re.sub(r'(\d+)-(\d+)-(\d+)T(\d+):?(\d+).*', r'\1/\2/\3/\4\5Z/', j['reference_time']); t = g(B + '?list-type=2&max-keys=4&prefix=' + p)[1].decode(); print('   ', p, re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)', t)[:4])
st, b = g('https://warehouse.ausseabed.gov.au/geoserver/wcs?service=WCS&version=2.0.1&request=GetCapabilities', t=60); t = b.decode('utf8', 'replace')
ids = re.findall(r'<wcs:CoverageId>([^<]+)</wcs:CoverageId>', t); print(len(ids), [x for x in ids if re.search(r'(?i)250m|bass|tasm|national|austr|nsw|south_east|ausbathy', x)][:60])
