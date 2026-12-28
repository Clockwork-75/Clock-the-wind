# the race of 2026 for the study of the polars (collected daily, 28 Dec evening): every official position since the start, and the wind of three models and the current
# at the places and hours where the boats were. Printed packed into the log (P1 …), nothing else is kept.
import json, urllib.request, time, base64, zlib, concurrent.futures as cf, datetime as D
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}; B = 'https://feeds.cycaracing.com/v2/races/199/'; T0 = 1798250400; ST = .25; N = [0, time.time()]
def get(u, n=3):
    for i in range(n):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40).read())
        except Exception as e: x = repr(e)[:120]; time.sleep(2 + 45 * ('429' in x))
    return x
s0 = D.datetime(2026, 12, 26, 13, 0); T = [s0 + D.timedelta(minutes=10 * i) for i in range(int((time.time() - T0) // 600) + 1)]
with cf.ThreadPoolExecutor(4) as ex: R = list(ex.map(lambda t: get(B + 'at/%s/status' % t.strftime('%Y%m%d%H%M'), 2), T))
rows, cells = [], set()
for k, j in enumerate(R):
    if not isinstance(j, list): print('nema', T[k], str(j)[:80]); continue
    if k == 6: print('primjer', json.dumps(j[0])[:900])
    for e in j:
        p = e.get('position') or {}
        if p.get('latitude') is None: continue
        rows.append([k, e['raceEntryId'], round(p['latitude'], 5), round(p['longitude'], 5), p.get('speedOverGround'), p.get('courseOverGround'), p.get('distanceToGo')])
        for a in (0, 1):
            for b in (0, 1): cells.add((int(p['latitude'] // ST + a), int(p['longitude'] // ST + b)))
L = [j for j in R if isinstance(j, list)][-1]   # who has finished, who has retired, how far the others are
def st(e): p = e.get('position') or {}; return e.get('raceStatus') or p.get('raceStatus') or '-'
import collections; print('STANJE', collections.Counter(st(e) for e in L)); print('STANJE prvi', json.dumps(min(L, key=lambda e: float((e.get('position') or {}).get('distanceToGo') or 999)))[-900:])
print('STANJE do cilja', sorted(round(float((e.get('position') or {}).get('distanceToGo') or 0)) for e in L))
C = sorted(cells); print('snimki', len(T), 'redova', len(rows), 'točaka', len(C)); W = {}
def ask(m):
    out = []
    for i in range(0, len(C), 60):
        q = C[i:i + 60]; N[0] += len(q)
        while N[0] > 480 * (1 + (time.time() - N[1]) / 60): time.sleep(1)   # at most ~480 places a minute
        p = f"?latitude={','.join(str(a * ST) for a, b in q)}&longitude={','.join(str(b * ST) for a, b in q)}&start_date=2026-12-26&end_date={time.strftime('%Y-%m-%d', time.gmtime(time.time() + 86400))}&timeformat=unixtime&wind_speed_unit=kn&cell_selection=sea"
        j = get(('https://marine-api.open-meteo.com/v1/marine' + p + '&hourly=ocean_current_velocity,ocean_current_direction,wave_height') if m == 'cur' else ('https://api.open-meteo.com/v1/forecast' + p + f'&hourly=wind_speed_10m,wind_direction_10m&models={m}'))
        if isinstance(j, str): print(m, i, j); return m, None
        for x in j if isinstance(j, list) else [j]: h = x['hourly']; out.append([h['ocean_current_velocity'], h['ocean_current_direction'], h['wave_height']] if m == 'cur' else [h['wind_speed_10m'], h['wind_direction_10m']])
        if i == 0: print(m, (j[0] if isinstance(j, list) else j)['hourly_units'])
    return m, out
with cf.ThreadPoolExecutor(1) as ex:
    for m, o in ex.map(ask, ['ecmwf_ifs', 'ecmwf_ifs025', 'ukmo_global_deterministic_10km', 'cur']): W[m] = o
z = base64.b85encode(zlib.compress(json.dumps({'rows': rows, 'cells': C, 'step': ST, 'wind': W}, separators=(',', ':')).encode(), 9)).decode(); print('duljina', len(z))
for i in range(0, len(z), 8000): print('P1 ' + z[i:i + 8000])
