# the Open-Meteo archive exactly as js/debrieftab.js asks it: 81 points, 3 models, CORS, days from last week back to last year
import json, time, urllib.request
la, lo = [], []
for j in range(9):
    for i in range(9):
        la.append('%.3f' % (43.0 + j * .06))
        lo.append('%.3f' % (16.0 + i * .08))
for day in ('2026-12-19', '2026-09-12', '2025-09-13'):
    for m in ('italia_meteo_arpae_icon_2i', 'icon_eu', 'best_match'):
        u = 'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&start_date=%s&end_date=%s&hourly=wind_speed_10m,wind_direction_10m&models=%s&wind_speed_unit=kn&timeformat=unixtime&timezone=GMT&cell_selection=nearest' % (','.join(la), ','.join(lo), day, day, m)
        t = time.time()
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers={'Origin': 'https://example.org', 'User-Agent': 'Mozilla/5.0'}), timeout=30)
            q = json.loads(r.read())
            v = [x for p in q for x in p['hourly']['wind_speed_10m']]
            ok = [x for x in v if x is not None]
            print(day, m, r.status, 'CORS', r.headers.get('access-control-allow-origin'), len(q), 'tocaka', len(q[0]['hourly']['time']), 'h, popunjeno %d%%' % (100 * len(ok) / len(v)), 'max', max(ok) if ok else None, list(q[0]['hourly']), '%.1f s' % (time.time() - t))
        except Exception as e:
            print(day, m, 'GRESKA', getattr(e, 'code', ''), e.read()[:200] if hasattr(e, 'read') else e)
