# the wind on the past tracks (cells of a third of a degree the 100-footers sailed through) + the newest races' tracks
import json, urllib.request, zlib, base64, time, sys, os
UA = {'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}
def get(u, n=6):
    err = ''
    for k in range(n):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60))
        except Exception as e: err = str(e); time.sleep(25 if '429' in err else 2)
    return {'err': err}
C = json.load(open('rsh_cells.json')); O = {}; A = 'https://archive-api.open-meteo.com/v1/archive'
for u in ('196/entries', '190/entries', '183/entries', '194/entries'):
    r = u.split('/')[0]; e = get('https://feeds.cycaracing.com/v2/races/' + u, 2); q = [x for x in e if any(w in x['name'].lower() for w in ('loyal', 'infotrack', 'wild thing', 'palm beach', 'comanche', 'lawconnect'))] if isinstance(e, list) else []
    for x in q:
        for at in ('live', ):
            t = get(f"https://feeds.cycaracing.com/v2/races/{r}/entries/{x['raceEntryId']}/track/at/{at}", 1); print('TRAG', r, x['name'], x['raceEntryId'], len(t) if isinstance(t, list) else t, json.dumps(t[5])[:200] if isinstance(t, list) and len(t) > 5 else '')
            if isinstance(t, list) and len(t) > 12: O.setdefault('new', []).append([r, x['name'], [[k, z['latitude'], z['longitude'], float(z['speedOverGround'] or 0), int(float(z['courseOverGround'] or 0))] for k, z in enumerate(t) if z.get('latitude')]])
sys.stdout.flush(); t0 = time.time(); n = 0
for m in ('ecmwf_ifs', 'era5', 'cur'):
    for r, c in C.items():
        if m == 'cur' and c['a'] < '2022-07': continue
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
