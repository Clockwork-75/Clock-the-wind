# Clock the RSH – downwind part of the polars brought closer to what the boats really do in the race of 2026.
# Source: official positions of the first 16 hours, half-hour windows with the wind on the quarter or astern (TWA from 115°, 6–18 kn),
# current taken off. The wind on the boat is not measured and the models differ by ~20 %, so a boat is compared only with the boats
# within 25 miles at the same moment (mean of ECMWF 9 km, ECMWF 0.25° and UKMO): the error of the wind falls out.
# krma_2026.json = entry → %: HALF of the measured difference, at most ±6 %, the median of the fleet is 0. Learnt on the first 7–13 hours
# and tested on the hours after them, it made the error of the relative speed smaller in all 7 tests, by 0.3–0.7 points of 7–12.
# The four 100-footers stay as measured from 16 races (tune_100.py); boats with fewer than 12 windows stay too.
# Full from 125° (nothing below 105°) and at 6–16 kn, fading out to 24 kn, where nothing was measured.
# Usage: tune_krma.py <fleet.json>   (idempotent: always starts from the polar kept in "polar0")
import sys, json, os
def lerp(xs, ys, x):
    if x <= xs[0]: return ys[0]
    if x >= xs[-1]: return ys[-1]
    i = next(i for i in range(len(xs) - 1) if xs[i + 1] >= x); return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i])
fa, fw = lambda a: lerp([105, 125], [0, 1], a), lambda w: lerp([4, 6, 16, 24], [.5, 1, 1, 0], w)
def tune(F):
    D = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'krma_2026.json')))
    for k in [k for k in F['polars'] if k.startswith('K26/')]: del F['polars'][k]
    for b in F['boats']:
        b['polar'] = b.pop('polar0', b['polar']); b.pop('dw', None); d = D.get(str(b.get('entry')))
        if not d: continue
        p = F['polars'][b['polar']]; q = {**p, 'runVMG': [round(v * (1 + d / 100 * fw(w) * fa(g)), 3) for v, w, g in zip(p['runVMG'], p['tws'], p['gybeAngle'])],
             'table': [{**r, 'bsp': [round(v * (1 + d / 100 * fw(w) * fa(r['twa'])), 3) for v, w in zip(r['bsp'], p['tws'])]} for r in p['table']]}
        k = 'K26/%s' % b['entry']; F['polars'][k] = q; b['polar0'] = b['polar']; b['polar'] = k; b['dw'] = d
    return F
if __name__ == '__main__':
    F = tune(json.load(open(sys.argv[1]))); json.dump(F, open(sys.argv[1], 'w'), separators=(',', ':'), ensure_ascii=False)
