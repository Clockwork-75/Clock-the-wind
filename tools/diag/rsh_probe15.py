"""Probe (CI): does EUMETNET MeteoGate (CC BY 4.0) carry the new Croatian automatic stations, and how often?"""
import json, urllib.request, urllib.parse, datetime as dt, concurrent.futures as F
B = 'https://observations.meteogate.eu/collections/observations/'
def get(p, **q):
    try:
        with urllib.request.urlopen(urllib.request.Request(B + p + '?' + urllib.parse.urlencode(q), headers={'User-Agent': 'ClockTheWind-probe/1.0', 'Accept': 'application/json'}), timeout=40) as r: return r.status, json.loads(r.read())
    except Exception as e: return repr(e)[:160], {}
st, L = get('locations', bbox='13.0,42.0,18.8,45.65'); f = L.get('features', []); print(st, len(f))
P = sorted((x['id'], x['properties'].get('name'), *x['geometry']['coordinates'][:2]) for x in f)
print([p for p in P if p[0].startswith('0-191') or '-0-14' in p[0]][:200])
now = dt.datetime.now(dt.timezone.utc); win = (now - dt.timedelta(hours=2)).strftime('%Y-%m-%dT%H:%M:%SZ') + '/' + now.strftime('%Y-%m-%dT%H:%M:%SZ')
want = {'Silba': (44.3706, 14.6959), 'Korcula': (42.9607, 17.1319), 'Karlobag': (44.5334, 15.0701), 'Savudrija': (45.4898, 13.4909), 'Rab': (44.7556, 14.7687), 'Porer': (44.7581, 13.8908), 'Bol': (43.2657, 16.6459)}
def one(k):
    la, lo = want[k]; n = min(P, key=lambda p: (p[3] - la) ** 2 + ((p[2] - lo) * .72) ** 2); d = (((n[3] - la) * 111) ** 2 + ((n[2] - lo) * 80) ** 2) ** .5
    st, D = get('locations/' + n[0], datetime=win); o = []
    for c in D.get('coverages', [D] if D.get('type') == 'Coverage' else []):
        t = c['domain']['axes']['t']['values']; o += [(k_, len(t), t[-1][11:16], r['values'][-1]) for k_, r in c['ranges'].items() if 'wind' in k_]
    return f'{k}: najbliza {n[:2]} {d:.1f} km {st} {o[:8]}'
for x in F.ThreadPoolExecutor(7).map(one, want): print(x)
