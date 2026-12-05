# Diagnostic: ICON-D2's native cells near central Dalmatia – where they are and which have data (bitmap)
import urllib.request, re, numpy as np, eccodes, urllib.parse
B = 'https://opendata.dwd.de/weather/nwp/v1/m/icon-d2/p/'
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'clock-the-wind'}), timeout=120).read()
ls = lambda u: [m.rstrip('/') for m in re.findall(r'href="([^"?]+)"', get(u).decode('latin1')) if m != '../']
def dec(b):
    h = eccodes.codes_new_from_message(b); v = eccodes.codes_get_values(h).astype(float)
    bm = eccodes.codes_get_long(h, 'bitmapPresent'); mv = eccodes.codes_get_double(h, 'missingValue'); eccodes.codes_release(h)
    if bm: v[v == mv] = np.nan
    return v, bm
run = sorted(ls(B + 'U_10M/r/'))[-2]; print('run', urllib.parse.unquote(run))
def first(v, r): fs = ls(f'{B}{v}/r/{r}/s/'); return dec(get(f'{B}{v}/r/{r}/s/{fs[0]}'))[0]
lat, lon = first('CLAT', run), first('CLON', run)
if np.nanmax(np.abs(lat)) < 2: lat, lon = np.degrees(lat), np.degrees(lon)
u, bm = dec(get(f'{B}U_10M/r/{run}/s/PT003H00M.grib2'))
print('cells', len(lat), 'bitmap', bm, 'missing total', int(np.isnan(u).sum()))
for lo in np.arange(13.0, 19.01, 0.5):
    s = (lon >= lo - 0.05) & (lon < lo + 0.05)
    if not s.any(): print(f'{lo:5.1f}E  nema ćelija'); continue
    ok = s & ~np.isnan(u)
    print(f'{lo:5.1f}E  ćelije od {lat[s].min():.2f}N · s podacima od {lat[ok].min() if ok.any() else float("nan"):.2f}N')
