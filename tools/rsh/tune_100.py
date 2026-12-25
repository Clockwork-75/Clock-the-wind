# Clock the RSH – the three 100-footers without a polar of their own: a sailor's judgement laid over the certificates.
# Loyal (Scallywag × 1.05) is the yardstick and stays as she is; InfoTrack and Palm Beach XI are set against her:
#   reaching (TWA 75–120)   10–17 kn: Palm Beach XI (foil) 2 % faster than both;  from 20 kn: Loyal 2 % faster than both
#   running (gybe angles)   up to 12 kn: InfoTrack 2 % faster than both;           from 14 kn: Loyal 2 % faster than both
#   upwind                  Loyal 2 % faster than both in every wind
# Between the zones the change is gradual. Reaching below 9 kn everything is as in the source polars.
# Usage: tune_100.py <fleet.json>   (idempotent: always starts from the source polars, which stay in the file)
import sys, json
G, TWS = 1.0202, [4, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 19, 20, 24]
BASE = {'Loyal': 'AUS/HKG2276*1.05', 'InfoTrack': 'AUS/HKG2276', 'Palm Beach XI': 'AUS/AUS10001'}
NOTE = {'Loyal': 'uz vjetar, jak vjetar u bok i krma +2 %', 'InfoTrack': 'krma do 12 kn +2 %', 'Palm Beach XI': 'bok 10–17 kn +2 % (foil)'}
def lerp(xs, ys, x):
    if x <= xs[0]: return ys[0]
    if x >= xs[-1]: return ys[-1]
    i = next(i for i in range(len(xs) - 1) if xs[i + 1] >= x); return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i])
def resample(p):
    k = lambda w: min(1, w / p['tws'][0]) ** 1.15   # light air below the first column, as in js/polar.js
    sp = lambda ys: [lerp(p['tws'], ys, w) * k(w) for w in TWS]; an = lambda ys: [lerp(p['tws'], ys, w) for w in TWS]
    return {'tws': TWS, 'beatAngle': an(p['beatAngle']), 'beatVMG': sp(p['beatVMG']), 'gybeAngle': an(p['gybeAngle']), 'runVMG': sp(p['runVMG']), 'table': [{'twa': r['twa'], 'bsp': sp(r['bsp'])} for r in p['table']]}
# boat speed as a share of Loyal's: knots → factor (None = source polar)
REACH = {'InfoTrack': [(10, 1), (17, 1), (20, 1 / G)], 'Palm Beach XI': [(10, G), (17, G), (20, 1 / G)]}
RUN = {'InfoTrack': [(4, G), (12, G), (14, 1 / G)], 'Palm Beach XI': [(4, 1), (12, 1), (14, 1 / G)]}
def tune(F):
    P = F['polars']; Q = {n: resample(P[k]) for n, k in BASE.items()}; L = Q['Loyal']; LT = {r['twa']: r['bsp'] for r in L['table']}
    for n in REACH:
        q = Q[n]; f = [lerp(*zip(*REACH[n]), w) for w in TWS]; g = [lerp(*zip(*RUN[n]), w) for w in TWS]
        on = [max(0, min(1, (w - 8) / 2)) for w in TWS]                                      # reaching: fades in from 8 to 10 kn
        for k in ('beatAngle', 'gybeAngle'): q[k] = L[k]   # same VMG angles, or the router would read another VMG difference off the curve
        src = {r['twa']: r['bsp'] for r in q['table']}
        share = lambda a, i: src[a][i] / LT[a][i] * (1 - on[i]) + f[i] * on[i]               # reaching speed as a share of Loyal's
        for r in q['table']:
            a = r['twa']; r['bsp'] = [LT[a][i] * (g[i] if a > 120 else share(a, i) if a >= 75 else 1 / G if a < 60 else (1 / G + share(75, i)) / 2) for i in range(len(TWS))]
        q['beatVMG'] = [v / G for v in L['beatVMG']]
        q['runVMG'] = [v * g[i] for i, v in enumerate(L['runVMG'])]
    for n, q in Q.items():
        for k in ('beatVMG', 'runVMG'): q[k] = [round(x, 3) for x in q[k]]
        for k in ('beatAngle', 'gybeAngle'): q[k] = [round(x, 2) for x in q[k]]
        for r in q['table']: r['bsp'] = [round(x, 3) for x in r['bsp']]
        P['RSH/' + n] = q; b = next(b for b in F['boats'] if b['name'] == n)
        b['polar'] = 'RSH/' + n; b['pk'] = 'p'; b['cert'] = b['cert'].split(' · prilagođeno')[0] + ' · prilagođeno: ' + NOTE[n]
    return F
if __name__ == '__main__':
    F = tune(json.load(open(sys.argv[1]))); json.dump(F, open(sys.argv[1], 'w'), separators=(',', ':'), ensure_ascii=False)
