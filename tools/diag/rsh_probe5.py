# the wind on the past tracks (cells of a third of a degree the 100-footers sailed through) + the newest races' tracks
import urllib.request as _u, json as _j
for _r in (196, 190, 183, 194): _x = _j.load(_u.urlopen(_u.Request(f"https://feeds.cycaracing.com/v2/races/{_r}", headers={"User-Agent": "ClockTheRSH/1.0 (non-commercial)"}), timeout=20)); print("START", _r, _x.get("startDateUtc"), _x.get("name"))
import json, urllib.request, zlib, base64, time, sys, os
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}
def get(u, n=6):
    err = ''
    for k in range(n):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60))
        except Exception as e: err = str(e); time.sleep(25 if '429' in err else 2)
    return {'err': err}
C = json.load(open('rsh_cells2.json')); O = {}; A = 'https://archive-api.open-meteo.com/v1/archive'
t0 = time.time(); n = 0
for m in ('ecmwf_ifs', 'era5', 'cur'):
    for r, c in C.items():
        pass
        o = []
        for i in range(0, len(c['c']), 50):
            q = c['c'][i:i + 50]; n += len(q)
            while n > 550 * (1 + (time.time() - t0) / 60): time.sleep(2)
            p = f"?latitude={','.join(str(a) for a, b in q)}&longitude={','.join(str(b) for a, b in q)}&start_date={c['a']}&end_date={c['b']}&wind_speed_unit=kn"
            j = get('https://marine-api.open-meteo.com/v1/marine' + p + '&hourly=ocean_current_velocity,ocean_current_direction') if m == 'cur' else get(A + p + f'&hourly=wind_speed_10m,wind_direction_10m&models={m}&cell_selection=sea')
            if isinstance(j, dict) and 'err' in j: print(m, r, j); o += [None] * len(q); continue
            for x in (j if isinstance(j, list) else [j]):
                h = x['hourly']; a, b = (h['ocean_current_velocity'], h['ocean_current_direction']) if m == 'cur' else (h['wind_speed_10m'], h['wind_direction_10m']); o.append([a, b])
        O[f'{m}:{r}'] = o; print(m, r, len(o), sum(1 for x in o if x and x[0][5] is not None), round(time.time() - t0)); sys.stdout.flush()
z = base64.b85encode(zlib.compress(json.dumps(O, separators=(',', ':')).encode(), 9)).decode(); print('LEN', len(z)); [print('@@' + z[i:i + 4000]) for i in range(0, len(z), 4000)]
