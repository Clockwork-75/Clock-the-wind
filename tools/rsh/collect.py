"""Clock the RSH – live measurements along the Sydney–Hobart course (Bureau of Meteorology, anonymous FTP) → branch `obs-rsh`.

Same program as the Adriatic one (tools/obs/collect.py: history, scoring of the models, MOJA 2.1, series): only the
places, the reading of the source, the signals and the pressure gradients are replaced here.
Usage: collect.py <out dir>
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, '..', 'obs', 'collect.py'), encoding='utf-8').read()
def cut(a, b, new):
    global src
    i = src.index(a); j = src.index(b, i); src = src[:i] + new + src[j:]
cut('import buoy_read as BR', '\n', '')
cut('BUOYS = [', '# 7.4.4: models no longer', '''
ST = json.load(open(os.path.join(HERE, 'stations.json'), encoding='utf-8'))
REGISTRY = [('b:' + s['wmo'], s['name'], s['kind'], s['lat'], s['lon'], [('amp', s['wmo'])]) for s in ST]
ZONE = {'b:' + s['wmo']: s['zone'] for s in ST}
INLAND = []
VOL, VOL_IDS = [], set()      # no volunteer stations here
def cro_usable(sid): return True
''')
cut('EXCLUDE_MODELS = {', '\n', 'EXCLUDE_MODELS = set()')
cut('# ---------------- buoys ----------------', '# the last time every source answered', r'''
# ---------------- Bureau of Meteorology: every state's latest observations + the last 72 h, anonymous FTP ----------------
import ftplib, io, tarfile
hist.setdefault('amp', {}); want = {s['wmo'] for s in ST}
CARD = {c: i * 22.5 for i, c in enumerate(['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'])}
def put(wmo, t, v):
    v = {k: x for k, x in v.items() if x is not None}
    if v.get('wspd') is not None and not 0 <= v['wspd'] <= 130: v.pop('wspd')
    if 'wgust' in v and 'wspd' in v and v['wgust'] < v['wspd']: v.pop('wgust')
    if v: hist['amp'].setdefault(wmo, {}).setdefault(str(int(round(t / 600) * 600)), {}).update(v)
n72 = n10 = 0
def ftp_get(path):
    for k in range(3):
        try:
            b = io.BytesIO()
            with ftplib.FTP('ftp.bom.gov.au', timeout=45) as f: f.login(); f.voidcmd('TYPE I'); f.retrbinary('RETR ' + path, b.write)
            return b.getvalue()
        except Exception as e: err = e; time.sleep(2)
    raise err
for state in 'NVT':
    first = max((len(v) for k, v in hist['amp'].items()), default=0)
    try:      # 72 h of every station (JSON in one archive): nothing is lost when GitHub runs late
        with tarfile.open(fileobj=io.BytesIO(ftp_get(f'/anon/gen/fwo/ID{state}60910.tgz'))) as tf:
            for m in tf.getmembers():
                w = re.search(r'\.(\d{5})\.json$', m.name)
                if not w or w.group(1) not in want: continue
                for r in json.load(tf.extractfile(m))['observations']['data']:
                    t = dt.datetime.strptime(r['aifstime_utc'], '%Y%m%d%H%M%S').replace(tzinfo=dt.timezone.utc).timestamp()
                    if t < now - 73 * H: continue
                    wd = CARD.get(r.get('wind_dir'))
                    put(w.group(1), t, {'wspd': num(r.get('wind_spd_kt')), 'wgust': num(r.get('gust_kt')), 'wdir': wd, 'pres': num(r.get('press_msl') or r.get('press')), 'tair': num(r.get('air_temp')), 'rh': num(r.get('rel_hum'))}); n72 += 1
    except Exception as e: print('!! BOM 72 h', state, e)
    try:
        root = ET.fromstring(ftp_get(f'/anon/gen/fwo/ID{state}60920.xml'))
        for st in root.iter('station'):
            if st.get('wmo-id') not in want: continue
            for p in st.iter('period'):
                t = dt.datetime.fromisoformat(p.get('time-utc').replace('Z', '+00:00')).timestamp()
                e = {x.get('type'): num(x.text) for x in p.iter('element')}
                sp = e.get('wind_spd')
                if sp is None and e.get('wind_spd_kmh') is not None: sp = round(e['wind_spd_kmh'] / 1.852, 1)
                gu = e.get('wind_gust_spd')
                if gu is None and e.get('gust_kmh') is not None: gu = round(e['gust_kmh'] / 1.852, 1)
                put(st.get('wmo-id'), t, {'wspd': sp, 'wgust': gu, 'wdir': e.get('wind_dir_deg'), 'pres': e.get('msl_pres') or e.get('qnh_pres') or None, 'tair': e.get('air_temperature'), 'rh': e.get('rel-humidity')}); n10 += 1
    except Exception as e: errors.append(f'BOM {state}: {e}'); print('!! BOM', state, e)
print(f'BOM: {n10} postaja sada, {n72} mjerenja iz 72-satne arhive')
if not n10 and not n72: print('BOM ne odgovara'); 
hist.setdefault('sea', {})

''')
cut('inland = [hist', '# ---------------- scoring the models', r'''
signals = []
def sig(level, title, text, where=None): signals.append({'level': level, 'title': title, 'text': text, **({'where': where} if where else {})})
# the coast from south to north: where the southerly change ("southerly buster") has arrived and where not yet
COASTLINE = ['Gabo Island', 'Green Cape', 'Merimbula Airport', 'Montague Island', 'Moruya Airport', 'Ulladulla', 'Point Perpendicular', 'Kiama (Bombo)', 'Port Kembla', 'Bellambi', 'Wattamolla', 'Kurnell (Botany Bay)', 'Sydney Airport', 'Wedding Cake West (luka Sydney)', 'North Head (Sydney)']
def isS(p): return p.get('wdir') is not None and 135 <= p['wdir'] <= 235 and p.get('wspd', 0) >= 12
chain = [P[n] for n in COASTLINE if n in P and P[n].get('wspd') is not None]
south = [i for i, p in enumerate(chain) if isS(p)]
rest_ = [i for i, p in enumerate(chain) if p.get('wdir') is not None and (p['wdir'] <= 110 or p['wdir'] >= 270) and p.get('wspd', 0) >= 5]
if south and rest_ and max(south) < min(rest_):
    a, b = chain[max(south)], chain[min(rest_)]
    sig('jako' if max(p.get('wgust') or p['wspd'] for p in chain[:max(south) + 1]) >= 34 else 'umjereno', 'Južni obrat (southerly change) ide prema sjeveru', f'Južnjak je stigao do: {a["name"]} ({a["wspd"]:.0f} kn{f", udari {a.get("wgust"):.0f}" if a.get("wgust") else ""}); {b["name"]} ga još nema.')
elif len(south) >= max(4, 0.7 * len(chain)): sig('umjereno', 'Južnjak duž cijele obale NSW', f'Najjače: {max((chain[i] for i in south), key=lambda p: p["wspd"])["name"]} {max(chain[i]["wspd"] for i in south):.0f} kn. Uz istočnoaustralsku struju (prema jugu) more je tada kratko i strmo.')
ps, pn = pres(['Gabo Island', 'Mallacoota', 'Green Cape', 'Flinders Island']), pres(['Sydney Airport', 'North Head (Sydney)', 'Bellambi', 'Kiama (Bombo)', 'Port Kembla'])
if ps and pn and ps - pn >= 4: sig('jako' if ps - pn >= 8 else 'umjereno', 'Gradijent za južnjak uz NSW', f'Tlak kod Gabo Islanda {ps - pn:.1f} hPa viši nego u Sydneyu.')
if ps and pn and pn - ps >= 4: sig('jako' if pn - ps >= 8 else 'umjereno', 'Gradijent za sjevernjak uz NSW', f'Tlak u Sydneyu {pn - ps:.1f} hPa viši nego kod Gabo Islanda: NE/N vjetar, brza vožnja prema jugu.')
g34 = sorted([p for p in live_places if p.get('zone') != 'planina' and (p.get('wgust') or 0) >= 34], key=lambda p: -p['wgust'])
if g34: sig('jako', f'Olujni udari (34+ kn) – {len(g34)} ' + ('mjesto' if len(g34) == 1 else 'mjesta' if len(g34) < 5 else 'mjesta'), ', '.join(f'{p["name"]} {p["wgust"]:.0f}' for p in g34[:8]) + ' kn.')
for p in live_places:
    if p.get('zone') == 'planina': continue
    if p.get('dp3') is not None and p['dp3'] <= -3: sig('jako' if p['dp3'] <= -5 else 'umjereno', f'Pad tlaka – {p["name"]}', f'{p["dp3"]:+.1f} hPa u 3 h: dolazi fronta ili dolina.', p['name'])
    if p.get('dp3') is not None and p['dp3'] >= 4: sig('umjereno', f'Skok tlaka – {p["name"]}', f'{p["dp3"]:+.1f} hPa u 3 h: fronta je prošla.', p['name'])
    if p.get('dT1') is not None and p['dT1'] <= -4 and isS(p): sig('jako', f'Nagli pad temperature uz južnjak – {p["name"]}', f'{p["dT1"]:+.1f} °C u 1 h: prošao je southerly buster.', p['name'])
signals.sort(key=lambda s: s['level'] != 'jako')

''')
cut("(('bura_kv',", "    A, B_ = group(hi)", """(('jug_nsw', 'Južnjak uz NSW (Gabo − Sydney)', ['Gabo Island', 'Mallacoota', 'Green Cape'], ['Sydney Airport', 'Port Kembla', 'Nowra', 'Shellharbour Airport']),
                          ('bass', 'Zapadnjak u Bassovu prolazu (Gippsland − Tasmanija)', ['Wilsons Promontory', 'East Sale', 'Mallacoota', 'Hogan Island'], ['St Helens', 'Eddystone Point', 'Friendly Beaches', 'Swan Island']),
                          ('tas', 'Tasmanija istok (sjever − jug)', ['Flinders Island', 'Swan Island', 'Eddystone Point'], ['Hobart Airport', 'Cape Bruny', 'Maria Island'])):
""")
src = src.replace('https://clockwork-75.github.io/Clock-the-wind/data/models/points.json', 'https://raw.githubusercontent.com/Clockwork-75/Clock-the-wind/rsh-data/models/points.json')
src = re.sub(r"'note': 'DHMZ izvorni.*?'\}", "'note': 'Bureau of Meteorology (Australija) – izvorna 10-minutna i polusatna mjerenja.'}", src, flags=re.S)
# 10-minute values are not always on the full hour: the nearest one within 20 min scores the models
src = src.replace("v = s.get(str(t)) if src in ('amp', 'buoy', 'xml') else at(s, t, tol=20 * 60, key='wspd')", "v = at(s, t, tol=20 * 60, key='wspd')")
src = src.replace("__file__", "'" + os.path.join(HERE, 'x.py') + "'")
if __name__ == '__main__': exec(compile(src, 'rsh_collect', 'exec'), {'HERE': HERE, '__name__': 'rsh', 're': re})
