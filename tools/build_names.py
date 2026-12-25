# Names and sailing information for the chart from OpenStreetMap (© OpenStreetMap contributors, ODbL) -> data/names.json
# bays, capes, islands, rocks, straits, towns, marinas, anchorages, fuel, lights with their character, peaks near the sea.
# Runs in GitHub Actions (.github/workflows/nazivi.yml) only when this file changes; the app reads the finished file, also offline.
import json, math, os, re, sys, time, urllib.parse, urllib.request
import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOX = (39.7, 12.1, 45.85, 20.1)                       # the whole Adriatic
EAST = (41.7, 13.3, 45.6, 19.6)                       # small names only on the eastern side and around the islands
API = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
Q = {
    'uvala': (EAST, 'nwr[natural=bay][name]'), 'rt': (EAST, 'nwr[natural=cape][name];node[natural=peninsula][name]'),
    'otok': (BOX, 'nwr[place~"^(island|islet|archipelago)$"][name]'), 'hrid': (EAST, 'node["seamark:type"=rock];nwr[natural=reef][name];nwr[natural=shoal][name]'),
    'tjesnac': (BOX, 'nwr[natural=strait][name]'), 'mjesto': (BOX, 'node[place=city][name];node[place=town][name];node[place=village][name];node[place=hamlet][name]'),
    'marina': (BOX, 'nwr[leisure=marina];nwr["seamark:type"=harbour][name]'), 'sidro': (EAST, 'nwr["seamark:type"=anchorage];nwr["seamark:type"=mooring]'),
    'gorivo': (BOX, 'nwr[waterway=fuel]'),
    'svjetlo': (BOX, 'node["seamark:type"=light_major];node["seamark:type"=light_minor];node["seamark:type"=landmark];nwr[man_made=lighthouse]'), 'vrh': (EAST, 'node[natural=peak][name][ele]'),
}


def ask(box, sel):
    q = '[out:json][timeout:170][bbox:%s];(%s;);out body bb;' % (','.join(map(str, box)), sel)
    for k in range(9):
        try:
            r = urllib.request.Request(API[k % 3], data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': 'chart-names-builder/1.0'})
            return json.loads(urllib.request.urlopen(r, timeout=190).read())['elements']
        except Exception as e:
            print('  ', API[k % 3], e, flush=True)
            time.sleep(15 + 8 * k)
    print('  !! bez odgovora, preskačem', flush=True)
    return []


def coast_points():
    # every shoreline vertex of the app's own coast (delta coded lon, lat) on a 0.02 degree grid of cells
    c, cells, n = json.load(open(HERE + '/data/coast.json')), {}, 0
    for line in c['lines']:
        p = np.cumsum(np.array(line['p'], float).reshape(-1, 2), axis=0) / c['scale']
        for lo, la in p:
            cells.setdefault((int(la / .02), int(lo / .02)), []).append((la, lo))
            n += 1
    print('obala: tocaka', n, flush=True)
    return cells


def light(t):
    # "Fl(2) W 10s 45m 18M" as on the paper chart
    g = lambda k: t.get('seamark:light:' + k) or t.get('seamark:light:1:' + k)
    if not g('character'):
        return ''
    c = ''.join({'white': 'W', 'red': 'R', 'green': 'G', 'yellow': 'Y'}.get(x, '') for x in (g('colour') or '').split(';'))
    return ' '.join(x for x in [g('character') + ('(%s)' % g('group') if g('group') else ''), c, g('period') and g('period') + 's', g('height') and g('height') + 'm', g('range') and g('range') + 'M'] if x)


def main():
    cells = coast_points()

    def shore(la, lo, km):
        r = int(km / 1.6) + 1
        i, j, best = int(la / .02), int(lo / .02), 99.
        for a in range(i - r, i + r + 1):
            for b in range(j - r, j + r + 1):
                for p, q in cells.get((a, b), ()):
                    best = min(best, math.hypot((p - la) * 111.2, (q - lo) * 111.2 * .72))
        return best
    out, seen = [], {}
    for kind, (box, sel) in Q.items():
        E, n = ask(box, sel), 0
        for e in E:
            t = e.get('tags', {})
            la, lo = (e['lat'], e['lon']) if 'lat' in e else ((e['bounds']['minlat'] + e['bounds']['maxlat']) / 2, (e['bounds']['minlon'] + e['bounds']['maxlon']) / 2) if 'bounds' in e else (None, None)
            if la is None:
                continue
            b = e.get('bounds')
            km = max((b['maxlat'] - b['minlat']) * 111.2, (b['maxlon'] - b['minlon']) * 80) if b else 0
            name = re.sub(r'\s+', ' ', t.get('name:hr') if box is EAST and t.get('name:hr') else t.get('name') or t.get('seamark:name') or '').strip()[:40]
            k, x = kind, ''
            if kind == 'mjesto':
                k = {'city': 'grad', 'town': 'gradic', 'village': 'selo', 'hamlet': 'zaselak'}[t['place']]
                if shore(la, lo, {'grad': 12, 'gradic': 8, 'selo': 4, 'zaselak': 1.6}[k]) > {'grad': 60, 'gradic': 8, 'selo': 4, 'zaselak': 1.6}[k]:
                    continue
                x = int(re.sub(r'\D', '', t.get('population', '')) or 0)
            elif kind == 'svjetlo':
                x = light(t)
                if t.get('seamark:type') == 'landmark' and not x or shore(la, lo, 3) > 3:
                    continue
                try:
                    km = float(t.get('seamark:light:range') or t.get('seamark:light:1:range') or 0)
                except ValueError:
                    km = 0
                if not x and t.get('man_made') != 'lighthouse':
                    continue
            elif kind == 'vrh':
                m = re.match(r'\d+', t['ele'])
                if not m or int(m[0]) < 60 or shore(la, lo, 8) > 8:
                    continue
                x = int(m[0])
            elif shore(la, lo, 5) > (12 if kind == 'tjesnac' or kind == 'otok' and km > 6 else 3):
                continue
            if not name and k not in ('marina', 'sidro', 'gorivo', 'svjetlo', 'hrid'):
                continue
            key = (k, name)
            if any(math.hypot((p - la) * 111, (q - lo) * 80) < (1.2 if name else .15) for p, q in seen.get(key, ())):
                continue
            seen.setdefault(key, []).append((la, lo))
            out.append([k, name, round(la, 5), round(lo, 5), round(km, 1), x])
            n += 1
        print(kind, 'OSM', len(E), 'u karti', n, flush=True)
        time.sleep(4)
    if len(out) < 9000 or len({o[0] for o in out}) < 12:
        raise SystemExit('premalo imena: %d' % len(out))
    kinds = sorted({o[0] for o in out})
    json.dump({'src': '© OpenStreetMap contributors (ODbL)', 'kinds': kinds, 'p': [[kinds.index(o[0])] + o[1:] for o in out]}, open(HERE + '/data/names.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print('ukupno', len(out), 'KB', os.path.getsize(HERE + '/data/names.json') // 1024)
    print([o for o in out if o[0] == 'svjetlo'][:6], [o for o in out if o[0] == 'uvala'][:6])


main()
# run 3: the workflow now follows a branch that moved meanwhile
