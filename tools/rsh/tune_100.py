# Clock the RSH – polars of the four 100-footers, measured from their own races.
# Source: the official tracker (position every 10 minutes) of 16 races 2017–2026 – ten Sydney Hobarts and Gold Coasts, Cabbage
# Tree Island – laid over the ECMWF analysis (9 km) and checked with ERA5. Two boats within 30 miles at the same moment have the
# same wind error, so only the difference between them counts: 6105 pairs in 892 windows of 2 hours.
# The tables say how much faster (+) or slower (−) a boat is, in %, by wind angle (rows: 45, 75, 105, 140°) and wind speed
# (columns: 6, 11, 15, 20, 27 kn). Typical uncertainty ±1–2 %, Palm Beach XI and Wild Thing ±2–3 %.
#   Loyal (Comanche)     against the certificate polar of Scallywag; all races together
#   InfoTrack            against Loyal; mean of all races and of those since 2022, and in light air weighted with December 2026,
#                        the only race since the keel was made lighter (upwind half, elsewhere a quarter)
#   Wild Thing 100       against Loyal; mean of 2023–2025 and December 2026 (new, taller mast)
#   Palm Beach XI        against Loyal; mean of the same hull as Wild Oats XI (to 2019) and of 2025. Foils, keel and sails are
#                        new, so nothing measured describes them: reaching at 10–17 kn is a sailor's ESTIMATE (+2 %)
# Usage: tune_100.py <fleet.json>   (idempotent: always starts from the source polar, which stays in the file)
import sys, json
SRC, TWS = 'AUS/HKG2276', [4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 24]
A, W = [45, 75, 105, 140], [6, 11, 15, 20, 27]
LOYAL = [[1.5, 3.8, 3.3, 4.2, 4.4], [1.7, 3.6, 3.9, 4.5, 4.8], [2.5, 4.2, 5.2, 5.6, 5.6], [1.4, 3.4, 6.4, 7.1, 6.4]]
REST = {
    'InfoTrack': [[-0.6, 0.5, -0.6, -0.4, 0], [-2.3, -2.5, -1.7, -1.2, -0.5], [1.1, -0.8, -1.7, -2.1, -2.0], [2.0, -0.5, -3.8, -3.9, -3.6]],
    'Palm Beach XI': [[-1.9, -2.6, -3.0, -2.5, -2.5], [-0.8, 2.0, 2.0, -2.1, -2.2], [-0.3, 2.0, 2.0, -2.1, -2.1], [0.1, -1.7, -2.6, -1.9, -2.0]],
    'Wild Thing 100': [[-10.0, -9.6, -9.1, -8.1, -8.8], [-9.8, -9.5, -8.9, -8.2, -8.2], [-10.3, -9.7, -9.1, -8.5, -8.1], [-10.1, -10.0, -9.5, -8.9, -8.0]]}
NOTE = {'Tribeca Loyal': 'izmjereno iz utrka 2018.–2026.', 'InfoTrack': 'izmjereno iz utrka 2017.–2026.', 'Wild Thing 100': 'izmjereno iz utrka 2023.–2026.', 'Palm Beach XI': 'mjereno prije preinaka, bok 10–17 kn procjena'}
def lerp(xs, ys, x):
    if x <= xs[0]: return ys[0]
    if x >= xs[-1]: return ys[-1]
    i = next(i for i in range(len(xs) - 1) if xs[i + 1] >= x); return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i])
def resample(p):
    k = lambda w: min(1, w / p['tws'][0]) ** 1.15   # light air below the first column, as in js/polar.js
    sp = lambda ys: [lerp(p['tws'], ys, w) * k(w) for w in TWS]; an = lambda ys: [lerp(p['tws'], ys, w) for w in TWS]
    return {'tws': TWS, 'beatAngle': an(p['beatAngle']), 'beatVMG': sp(p['beatVMG']), 'gybeAngle': an(p['gybeAngle']), 'runVMG': sp(p['runVMG']), 'table': [{'twa': r['twa'], 'bsp': sp(r['bsp'])} for r in p['table']]}
def scale(p, S):   # the same angles for all, or the router would read another VMG difference off the curve
    f = lambda a, w: 1 + lerp(A, [lerp(W, r, w) for r in S], a) / 100
    return {'tws': TWS, 'beatAngle': p['beatAngle'], 'gybeAngle': p['gybeAngle'], 'beatVMG': [v * f(45, w) for v, w in zip(p['beatVMG'], TWS)], 'runVMG': [v * f(140, w) for v, w in zip(p['runVMG'], TWS)],
            'table': [{'twa': r['twa'], 'bsp': [v * f(r['twa'], w) for v, w in zip(r['bsp'], TWS)]} for r in p['table']]}
def tune(F):
    P = F['polars']; L = scale(resample(P[SRC]), LOYAL); Q = {'Tribeca Loyal': L, **{n: scale(L, S) for n, S in REST.items()}}
    for n, q in Q.items():
        for k, d in (('beatVMG', 3), ('runVMG', 3), ('beatAngle', 2), ('gybeAngle', 2)): q[k] = [round(x, d) for x in q[k]]
        for r in q['table']: r['bsp'] = [round(x, 3) for x in r['bsp']]
        P['RSH/' + n] = q; b = next(b for b in F['boats'] if b['name'] == n)
        b['polar'] = 'RSH/' + n; b['pk'] = 'p'; b['cert'] = b['cert'].split(' · ')[0] + ' · ' + NOTE[n]
    return F
if __name__ == '__main__':
    F = tune(json.load(open(sys.argv[1]))); json.dump(F, open(sys.argv[1], 'w'), separators=(',', ':'), ensure_ascii=False)
