import urllib.request, re, json
B = 'https://openmeteo.s3.amazonaws.com/'
def g(u): return urllib.request.urlopen(u, timeout=20).read()
for m in ('ecmwf_ifs', 'ukmo_global_deterministic_10km', 'ncep_gfs013', 'meteofrance_currents', 'dwd_icon_global_native', 'meteofrance_wave'):
    j = json.loads(g(B + f'data_spatial/{m}/latest.json')); print(m, {k: (v if k != 'crs_wkt' else v[-120:]) if k not in ('valid_times', 'variables') else (len(v), v[:3], v[-2:]) if k == 'valid_times' else [x for x in v if re.search('10m|gust|msl|current|wave', x)] for k, v in j.items()})
    p = f'data_spatial/{m}/' + j['reference_time'][:10].replace('-', '/') + '/'; t = g(B + '?list-type=2&max-keys=3&prefix=' + p).decode(); print('   ', p, re.findall(r'<Key>([^<]+)</Key>', t), re.findall(r'<Size>(\d+)', t))
