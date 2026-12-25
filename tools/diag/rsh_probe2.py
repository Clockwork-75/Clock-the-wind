import subprocess, sys
subprocess.run([sys.executable, '-m', 'venv', '/tmp/v2']); subprocess.run(['/tmp/v2/bin/pip', 'install', '-q', 'omfiles', 's3fs', 'numpy'])
open('/tmp/o.py', 'w').write(r'''
import time, json, urllib.request, numpy as np, fsspec
from omfiles import OmFileReader as R
from concurrent.futures import ThreadPoolExecutor
B = 'https://openmeteo.s3.amazonaws.com/'
def run(a):
    m, v, sl = a
    try:
        j = json.load(urllib.request.urlopen(B + f'data_spatial/{m}/latest.json')); rt = j['reference_time']; T = j['valid_times'][30]
        u = B + f"data_spatial/{m}/{rt[:10].replace('-', '/')}/{rt[11:13]}{rt[14:16]}Z/{T[:13]}{T[14:16]}.om"; t0 = time.time()
        fs = fsspec.filesystem('s3', anon=True); r = R.from_fsspec(fs, u.replace(B, 'openmeteo/')); c = r.get_child_by_name(v); o = f'{m} open {time.time() - t0:.2f}s shape {c.shape} chunks {c.chunks} scale {c.scale_factor} vars {[x for x in j["variables"] if any(k in x for k in ("precip", "temp", "cape", "humid", "dew", "rain", "light"))]}'
        t0 = time.time(); a = c[sl]; o += f'\n   read {a.shape} {time.time() - t0:.2f}s min {np.nanmin(a):.1f} max {np.nanmax(a):.1f} nan {np.isnan(a).mean():.2f} | {j["valid_times"][-1]} {len(j["valid_times"])}'
        return o
    except Exception as e: return m + ' ERR ' + repr(e)[:300]
f = lambda a, b: slice(a, b)
L = [('ecmwf_ifs', 'wind_u_component_10m', (0, f(5400000, 5500000))), ('ukmo_global_deterministic_10km', 'wind_speed_10m', (f(480, 620), f(2320, 2390))), ('ncep_gfs013', 'wind_u_component_10m', (f(380, 500), f(2770, 2850))),
     ('ncep_gfs025', 'wind_gusts_10m', (f(180, 230), f(1300, 1340))), ('meteofrance_currents', 'ocean_u_current', (f(430, 570), f(3900, 4010))), ('dwd_icon_global_native', 'wind_u_component_10m', (0, f(2000000, 2050000))), ('meteofrance_wave', 'wave_height', (f(430, 570), f(3900, 4010))),
     ('meteofrance_arpege_world025', 'wind_u_component_10m', (f(180, 230), f(1300, 1340))), ('ecmwf_aifs025_single', 'wind_u_component_10m', (f(180, 230), f(1300, 1340))), ('cmc_gem_gdps_15km', 'wind_u_component_10m', (f(300, 400), f(2100, 2200)))]
for o in ThreadPoolExecutor(10).map(run, L): print(o, flush=True)
''')
subprocess.run(['/tmp/v2/bin/python', '-u', '/tmp/o.py'])
