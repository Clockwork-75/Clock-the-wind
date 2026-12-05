# Diagnostic: can the new DWD native-grid ICON files be read (eccodes), and where are the cell coordinates?
import urllib.request, re, sys, io, bz2
def ls(u):
    try:
        t = urllib.request.urlopen(u, timeout=60).read().decode('latin1'); return [m for m in re.findall(r'href="([^"]+)"', t) if m != '../']
    except Exception as e: return ['ERR ' + str(e)]
for m in ('icon-eu', 'icon-d2'):
    v = ls(f'https://opendata.dwd.de/weather/nwp/v1/m/{m}/p/'); print(m, len(v), 'varijabli; CLAT/CLON/HSURF/FR_LAND:', [x for x in v if re.match(r'(CLAT|CLON|HSURF|FR_LAND|ELAT|ELON|RLAT|RLON)', x)])
    for x in [x for x in v if re.match(r'(CLAT|CLON)', x)][:2]: print('  ', x, ls(f'https://opendata.dwd.de/weather/nwp/v1/m/{m}/p/{x}')[:3])
print('lib:', ls('https://opendata.dwd.de/weather/lib/')[:20])
print('lib/cdo:', ls('https://opendata.dwd.de/weather/lib/cdo/')[:20])
import eccodes, numpy as np
u = 'https://opendata.dwd.de/weather/nwp/v1/m/icon-eu/p/U_10M/r/2026-12-05T00:00/s/PT012H00M.grib2'
b = urllib.request.urlopen(u, timeout=120).read()
h = eccodes.codes_new_from_message(b)
for k in ('gridType', 'numberOfDataPoints', 'numberOfGridUsed', 'numberOfGridInReference', 'uuidOfHGrid', 'packingType', 'shortName', 'typeOfLevel', 'level', 'stepRange', 'dataDate', 'dataTime'):
    try: print(k, eccodes.codes_get_string(h, k) if k != 'uuidOfHGrid' else eccodes.codes_get_string(h, k))
    except Exception as e: print(k, '?', e)
vals = eccodes.codes_get_values(h); print('vrijednosti', vals.shape, float(np.nanmin(vals)), float(np.nanmax(vals)), float(np.nanmean(vals)))
