import subprocess, sys, site, time, json, urllib.request
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '--break-system-packages', 'omfiles', 'fsspec', 's3fs', 'numpy'], capture_output=True); sys.path.append(site.getusersitepackages())
import omfiles, fsspec, numpy as np
from concurrent.futures import ThreadPoolExecutor
print('omfiles', getattr(omfiles, '__version__', '?'), [x for x in dir(omfiles) if not x.startswith('_')])
R = omfiles.OmFileReader; print([x for x in dir(R) if not x.startswith('_')])
fs = fsspec.filesystem('s3', anon=True)
def latest(m): return json.load(urllib.request.urlopen(f'https://openmeteo.s3.amazonaws.com/data_spatial/{m}/latest.json'))
for m, v, sl in (('ecmwf_ifs', 'wind_u_component_10m', None), ('ukmo_global_deterministic_10km', 'wind_speed_10m', (slice(480, 620), slice(2320, 2390))), ('ncep_gfs013', 'wind_u_component_10m', (slice(380, 500), slice(2770, 2850))), ('meteofrance_currents', 'ocean_u_current', (slice(430, 570), slice(3900, 4010))), ('dwd_icon_global_native', 'wind_u_component_10m', None)):
    try:
        j = latest(m); rt = j['reference_time']; d = rt[:10]; T = j['valid_times'][30]
        p = f"openmeteo/data_spatial/{m}/{d.replace('-', '/')}/{rt[11:13]}{rt[14:16]}Z/{T[:13]}{T[14:16]}.om"; t0 = time.time()
        r = R.from_fsspec(fs, p) if hasattr(R, 'from_fsspec') else R(fs.open(p, block_size=65536)); c = r.get_child_by_name(v) if hasattr(r, 'get_child_by_name') else None
        print(m, p[-40:], 'open', round(time.time() - t0, 2), 'shape', c.shape, 'chunks', getattr(c, 'chunks', None)); t0 = time.time()
        a = c[sl] if sl else c[(slice(None),) * (len(c.shape) - 1) + (slice(c.shape[-1] * 82 // 100, c.shape[-1] * 84 // 100),)]; print('   read', a.shape, round(time.time() - t0, 2), 's', float(np.nanmin(a)), float(np.nanmax(a)), 'nan', float(np.isnan(a).mean()))
    except Exception as e: print(m, 'ERR', repr(e)[:400])
