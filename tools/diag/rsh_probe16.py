import urllib.request, re
def g(u, n=1500):
    try:
        with urllib.request.urlopen(u, timeout=60) as r: b = r.read()
    except Exception as e:
        try: b = e.read()
        except Exception: b = str(e).encode()
    return b
print('### rsh_probe16')
B = 'https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=1.0.0&request='
c = g(B + 'GetCapabilities').decode('utf8', 'replace'); print(len(c), re.findall(r'<(?:wcs:)?name>([^<]+)', c)[:60])
print(re.sub(r'\s+', ' ', g(B + 'DescribeCoverage&coverage=emodnet:mean').decode('utf8', 'replace'))[:2500])
for res in ('0.00208333', '0.00104167', '0.0010416666667'):
    for f in ('image/tiff', 'GeoTIFF'):
        b = g(B + f'GetCoverage&coverage=emodnet:mean&crs=EPSG:4326&BBOX=16.0,43.0,16.5,43.4&format={f}&interpolation=nearest&resx={res}&resy={res}'); print(res, f, len(b), b[:4], re.sub(rb'<[^>]+>', b'', b[:1500])[-300:] if b[:1] == b'<' else '')
