# the 2025 race, hour by hour, with the wind of those days (Open-Meteo archive): material for testing "wind from the boats"
import json, urllib.request, datetime as dt, zlib, base64, concurrent.futures as cf, math
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}
def get(u):
    for k in range(3):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30))
        except Exception as e: err = e
    return {'err': str(err)}
B = 'https://feeds.cycaracing.com/v2/races/185/'
t0 = dt.datetime(2025, 12, 26, 13); T = [t0 + dt.timedelta(hours=h) for h in range(1, 73)]
def snap(t):
    j = get(B + 'at/' + t.strftime('%Y%m%d%H%M') + '/status'); o = []
    if isinstance(j, dict): return [str(j)[:80]]
    for e in j:
        p = e.get('position') or {}
        if e.get('raceId') == 185 and p.get('latitude') and p.get('isRacing'): o.append([e['raceEntryId'], round(p['latitude'], 3), round(p['longitude'], 3), float(p['speedOverGround'] or 0), int(float(p['courseOverGround'] or 0))])
    return o
with cf.ThreadPoolExecutor(8) as ex: S = list(ex.map(snap, T))
r = get(B + 'categories/1051/results/at/202512281900'); sail = {x['raceEntryId']: [x['sailNumber'], x['nameRace']] for x in r}
# the wind on a 0.5° grid of the course, from several models of that day and the reanalysis
P = [(la / 2, lo / 2) for la in range(-87, -66) for lo in range(296, 304) if abs(lo / 2 - (148.2 + (la / 2 + 43.3) * 0.33)) < 1.1]
M = {'era5': ('https://archive-api.open-meteo.com/v1/archive', 'era5'), 'ecmwf': ('https://historical-forecast-api.open-meteo.com/v1/forecast', 'ecmwf_ifs025'), 'ukmo': ('https://historical-forecast-api.open-meteo.com/v1/forecast', 'ukmo_global_deterministic_10km'), 'gfs': ('https://historical-forecast-api.open-meteo.com/v1/forecast', 'gfs_global'), 'icon': ('https://historical-forecast-api.open-meteo.com/v1/forecast', 'icon_global'), 'gem': ('https://historical-forecast-api.open-meteo.com/v1/forecast', 'gem_global')}
def wind(k):
    u, m = M[k]; out = []
    for i in range(0, len(P), 40):
        q = P[i:i + 40]; j = get(f"{u}?latitude={','.join(str(a) for a, b in q)}&longitude={','.join(str(b) for a, b in q)}&start_date=2025-12-26&end_date=2025-12-29&hourly=wind_speed_10m,wind_direction_10m&wind_speed_unit=kn&models={m}&cell_selection=nearest")
        if isinstance(j, dict) and ('err' in j or 'error' in j): return {'err': str(j)[:200]}
        for x in (j if isinstance(j, list) else [j]): out.append([[None if v is None else round(v, 1) for v in x['hourly']['wind_speed_10m']], x['hourly']['wind_direction_10m']])
    return out
with cf.ThreadPoolExecutor(6) as ex: W = dict(zip(M, ex.map(wind, M)))
print('snimke', [len(s) for s in S][::6], 'vjetar', {k: (len(v) if isinstance(v, list) else v) for k, v in W.items()})
z = base64.b85encode(zlib.compress(json.dumps({'S': S, 'sail': sail, 'P': P, 'W': W}, separators=(',', ':')).encode(), 9)).decode()
print('LEN', len(z)); [print('@@' + z[i:i + 4000]) for i in range(0, len(z), 4000)]
