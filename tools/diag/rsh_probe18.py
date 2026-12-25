# data for the test of the live correction (nowcast): archived short-range forecasts at every measuring place for the days we have,
# and 90 days of airport reports (Iowa State archive) with the forecasts at the same places. Printed packed into the log.
import subprocess, sys; subprocess.run([sys.executable, '-m', 'pip', 'install', '--quiet', 'numpy'], check=True); import site; site.addsitedir(site.getusersitepackages())
import base64, csv, datetime as dt, io, json, subprocess, time, urllib.parse, urllib.request, zlib
import numpy as np
UA = {'User-Agent': 'Mozilla/5.0 (chart relief builder)'}
def get(u, n=4):
    for k in range(n):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90).read()
        except Exception as e: err = (e, e.read()[:200] if hasattr(e, 'read') else ''); time.sleep(6 + 10 * k)
    print('GRESKA', u[:110], err); return None
MOD = ['italia_meteo_arpae_icon_2i', 'icon_eu', 'ecmwf_ifs025']
def forecasts(P, d0, d1):
    A = None
    for mi, m in enumerate(MOD):
        for i in range(0, len(P), 25):
            q = P[i:i + 25]; b = get('https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&start_date=%s&end_date=%s&hourly=wind_speed_10m,wind_direction_10m&models=%s&wind_speed_unit=kn&timeformat=unixtime&timezone=GMT' % (','.join('%.4f' % p[1] for p in q), ','.join('%.4f' % p[2] for p in q), d0, d1, m))
            if not b: continue
            j = json.loads(b); j = j if isinstance(j, list) else [j]
            for k, r in enumerate(j):
                h = r['hourly']
                if A is None: A = np.full((len(P), len(MOD), len(h['time']), 2), np.nan); T = h['time']
                s, g = np.array(h['wind_speed_10m'], float), np.radians(np.array(h['wind_direction_10m'], float)); A[i + k, mi, :, 0] = -s * np.sin(g); A[i + k, mi, :, 1] = -s * np.cos(g)
            time.sleep(1.5)
        print(m, 'popunjeno %.0f%%' % (100 * np.isfinite(A[:, mi]).mean()), flush=True)
    return T, A
def out(name, meta, arr):
    a = np.where(np.isfinite(arr), np.round(np.nan_to_num(arr) * 10), -32768).astype('<i2'); b = base64.b64encode(zlib.compress(json.dumps(meta).encode() + b'\0' + a.tobytes(), 9)).decode(); print(f'PODACI {name} {b}', flush=True)
subprocess.run('git fetch -q --depth 1 origin obs', shell=True, check=True); obs = json.loads(subprocess.check_output('git show FETCH_HEAD:obs.json', shell=True))
P = [(p['id'], p['lat'], p['lon']) for p in obs['places']]; print('mjesta', len(P))
T, A = forecasts(P, '2026-12-17', '2026-12-25'); out('mjesta', {'P': P, 'T': T, 'shape': A.shape}, A)
IC = 'LDPL LDRI LDZD LDSP LDDU LDLO LDSB LYTV LYPG LATI LIPQ LIPZ LIPR LIPY LIBP LIBD LIBR LIPE LIPK LIBF LIBG LIBN LJPZ LIVF LIBC'.split()
b = get('https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?' + '&'.join('station=' + s for s in IC) + '&data=drct&data=sknt&year1=2026&month1=9&day1=26&year2=2026&month2=12&day2=25&tz=Etc/UTC&format=onlycomma&latlon=yes&missing=M&trace=T&direct=no&report_type=3&report_type=4')
R = list(csv.DictReader(io.StringIO((b or b'').decode()))); print('METAR', len(R), R[:1])
loc, S = {}, {}
for r in R:
    if r['sknt'] in ('M', ''): continue
    t = int(dt.datetime.strptime(r['valid'], '%Y-%m-%d %H:%M').replace(tzinfo=dt.timezone.utc).timestamp()); s = float(r['sknt']); g = np.nan if r['drct'] in ('M', '') else np.radians(float(r['drct']))
    if s > 0 and g != g: continue
    loc[r['station']] = (float(r['lat']), float(r['lon'])); S.setdefault(r['station'], []).append((t, -s * np.sin(g) if s else 0., -s * np.cos(g) if s else 0.))
Q = [(k, *loc[k]) for k in S if len(S[k]) > 600]; print('zracne luke', [(q[0], len(S[q[0]])) for q in Q])
T, A = forecasts(Q, '2026-09-26', '2026-12-25'); O = np.full((len(Q), len(T), 2), np.nan); T0 = T[0]
for i, q in enumerate(Q):
    best = {}
    for t, u, v in S[q[0]]:
        h = round((t - T0) / 3600); d = abs(t - T0 - h * 3600)
        if 0 <= h < len(T) and d <= 1500 and (h not in best or d < best[h][0]): best[h] = (d, u, v)
    for h, (d, u, v) in best.items(): O[i, h] = u, v
print('popunjeno mjerenja %.0f%%' % (100 * np.isfinite(O).mean())); out('luke', {'P': Q, 'T0': T0, 'n': len(T), 'shape': A.shape}, A); out('lukeobs', {'shape': O.shape}, O)
