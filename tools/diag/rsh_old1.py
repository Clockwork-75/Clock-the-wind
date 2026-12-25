import urllib.request, json
B = 'https://feeds.cycaracing.com/v2/races/'
def g(p): return json.load(urllib.request.urlopen(urllib.request.Request(B + p, headers={'User-Agent': 'ClockTheRSH/1.0 (non-commercial)'}), timeout=20))
s = g('185/at/202512270600/status'); s.sort(key=lambda e: min([c['catPlace'] or 999 for c in e['categories'] if c['name'] == 'Line Honours'] or [999]))
print(json.dumps(s[0])); print(json.dumps(s[40])[:1800])
q = g('185/at/202512270600/summary'); print({k: v for k, v in q.items() if k != 'resultSummary'}, json.dumps(q['resultSummary'][0]))
l = g('185/at/live/status'); f = [e for e in l if e['position']]; print('uživo s pozicijom', len(f), 'od', len(l), json.dumps((f or l)[0])[:900])
t = g(f"185/entries/{s[0]['raceEntryId']}/track/at/202512270600"); print('trag', len(t), t[:3], t[-2:])
for c in g('185')['categories'][:4]: r = g(f"185/categories/{c['id']}/results/at/202512270600"); print(c['name'], len(r), json.dumps(r)[:700])
for sn in ('202512261300', '202512261310', '202512261320'):
    try: x = g(f'185/at/{sn}/status'); print(sn, len(x), sum(1 for e in x if e['position']))
    except Exception as e: print(sn, e)
print({e['position']['raceStatus'] for e in s if e['position']}, {e['position']['dataTypeCode'] for e in s if e['position']})
