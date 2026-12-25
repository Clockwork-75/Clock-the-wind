"""Clock the Wind – live measurements on the Adriatic, every ~10 minutes (GitHub Actions → branch `obs`).

 · 5 DHMZ meteo-oceanographic buoys (Kvarner, Blitvenica, Viški kanal, Palagruža, Molunat): read back from the
   graphs DHMZ publishes (buoy_read.py) – wind and gusts every 10 min, waves, pressure, air/sea temperature, humidity
 · DHMZ coastal stations, lighthouses and islands (hourly XML): wind, pressure + 3 h tendency, temperature, humidity
 · volunteer stations of Crometeo.hr by the sea, with their consent (7.5): shown apart, used only once proven
 · signals that often announce the wind before the models do: pressure falls/rises, the bura and jugo pressure
   gradients, sudden temperature drops, humidity rises, a wind spreading along the coast

Output: obs.json (now + last 72 h, for the app) and history.json (7 days, for scoring the models).
"""
import sys, os, json, math, time, gzip, urllib.request, urllib.error, email.utils, datetime as dt, xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(__file__))
import buoy_read as BR

ZG = ZoneInfo('Europe/Zagreb')
KN = 1.943844
H = 3600
OUT = sys.argv[1] if len(sys.argv) > 1 else 'obsdata'
os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (ClockTheWind sailing app; github actions)'}

BUOYS = [  # id, name, lat, lon (from the graph titles)
    ('Kvarner', 'Kvarner', 44 + 41 / 60, 14 + 9 / 60),
    ('Blitvenica', 'Blitvenica', 43 + 36 / 60, 15 + 34 / 60),
    ('Viski_kanal', 'Viški kanal', 43 + 8 / 60, 16 + 7 / 60),
    ('Palagruza', 'Palagruža', 42 + 29 / 60, 16 + 24 / 60),
    ('Molunat', 'Molunat', 42 + 24 / 60, 18 + 22 / 60),
]
# coastal / island / lighthouse stations of the hourly DHMZ XML (inland ones are only used for the bura gradient)
COAST = ['Sv. Ivan na pučini - svjetionik', 'Porer - svjetionik', 'Rovinj', 'Pula-aerodrom', 'Opatija', 'Rijeka', 'Rijeka-aerodrom',
         'Crikvenica', 'Malinska', 'Senj', 'Rab', 'Mali Lošinj', 'Mali Lošinj - Ćunski', 'Monte Kope', 'Zadar', 'Zadar-aerodrom',
         'Šibenik', 'Split-Marjan', 'Split-aerodrom', 'Hvar', 'Komiža', 'Makarska', 'Živogošće', 'Ploče', 'Lastovo',
         'Dubrovnik', 'Dubrovnik-aerodrom', 'Prevlaka']
INLAND = ['Gospić', 'Ogulin', 'Karlovac', 'Knin', 'Zavižan', 'Plaški', 'Bosiljevo']
COMPASS = {'N': 0, 'NNE': 22.5, 'NE': 45, 'ENE': 67.5, 'E': 90, 'ESE': 112.5, 'SE': 135, 'SSE': 157.5, 'S': 180, 'SSW': 202.5,
           'SW': 225, 'WSW': 247.5, 'W': 270, 'WNW': 292.5, 'NW': 315, 'NNW': 337.5}

# ---------------- the fixed list of places ("always ask everyone") ----------------
# Every run asks every source below. A place that does not answer stays on the map, grey, with "ne javlja se od …",
# and comes back by itself when its source answers again. One place can have several sources (DHMZ 10-min graph,
# hourly DHMZ XML, METAR, ARSO): they are merged – the freshest wind wins, the rest fills in what it lacks.
# feeds: ('buoy', id) DHMZ buoy graph · ('amp', code) DHMZ automatic station graph · ('xml', name) hourly DHMZ XML ·
#        ('metar', ICAO) airport · ('arso', id) Slovenian coastal station · ('izor', station id) Institute of Oceanography (IZOR)
# coordinates of amp-only places are approximate (from the station's location); XML places use DHMZ's own
REGISTRY = [
    # id, name, kind, lat, lon, feeds
    *[('b:' + b, n, 'buoy', round(la, 4), round(lo, 4), [('buoy', b)]) for b, n, la, lo in BUOYS],
    ('r:koper', 'Koper', 'station', 45.548, 13.725, [('arso', 'koper')]),
    ('r:portoroz', 'Portorož-aerodrom', 'station', 45.474, 13.616, [('arso', 'portoroz'), ('metar', 'LJPZ')]),
    ('s:Sv. Ivan na pučini - svjetionik', 'Sv. Ivan na pučini - svjetionik', 'lighthouse', 45.043, 13.614, [('amp', 'svivanpu'), ('xml', 'Sv. Ivan na pučini - svjetionik')]),
    ('s:Rovinj', 'Rovinj', 'station', 45.081, 13.640, [('xml', 'Rovinj')]),
    ('s:Pula-aerodrom', 'Pula-aerodrom', 'station', 44.896, 13.932, [('xml', 'Pula-aerodrom'), ('metar', 'LDPL')]),
    ('s:Monte Kope', 'Monte Kope', 'station', 44.812, 13.873, [('amp', 'montekop'), ('xml', 'Monte Kope')]),
    ('a:kamenjak', 'Kamenjak', 'station', 44.770, 13.910, [('amp', 'kamenjak')]),
    ('s:Porer - svjetionik', 'Porer - svjetionik', 'lighthouse', 44.758, 13.890, [('amp', 'porer'), ('xml', 'Porer - svjetionik')]),
    ('s:Opatija', 'Opatija', 'station', 45.337, 14.307, [('amp', 'opatija1'), ('xml', 'Opatija')]),
    ('s:Rijeka', 'Rijeka', 'station', 45.337, 14.443, [('amp', 'rijeka'), ('xml', 'Rijeka')]),
    ('a:bakarac', 'Bakarac', 'station', 45.283, 14.611, [('amp', 'bakarac')]),
    ('a:hreljin', 'Hreljin vijadukt', 'station', 45.290, 14.585, [('amp', 'hreljin')]),
    ('a:mostkrk', 'Most Krk', 'station', 45.252, 14.567, [('amp', 'mostkrk'), ('amp', 'mostkrk2')]),
    ('s:Rijeka-aerodrom', 'Rijeka-aerodrom', 'station', 45.224, 14.582, [('xml', 'Rijeka-aerodrom'), ('metar', 'LDRI')]),
    ('s:Crikvenica', 'Crikvenica', 'station', 45.173, 14.689, [('amp', 'crikveni'), ('xml', 'Crikvenica')]),
    ('s:Malinska', 'Malinska', 'station', 45.126, 14.527, [('amp', 'malinska'), ('xml', 'Malinska')]),
    ('a:povile', 'Povile', 'station', 45.112, 14.818, [('amp', 'povile')]),
    ('s:Senj', 'Senj', 'station', 44.993, 14.903, [('amp', 'senj'), ('xml', 'Senj')]),
    ('a:zavizan', 'Zavižan (Velebit)', 'station', 44.815, 14.976, [('amp', 'zavizan'), ('xml', 'Zavižan')]),
    ('s:Rab', 'Rab', 'station', 44.756, 14.769, [('amp', 'rab'), ('xml', 'Rab')]),
    ('a:prizna', 'Prizna', 'station', 44.618, 14.973, [('amp', 'prizna')]),
    ('s:Mali Lošinj', 'Mali Lošinj', 'station', 44.533, 14.472, [('amp', 'mlosinj'), ('xml', 'Mali Lošinj'), ('izor', '9')]),
    ('i:14', 'Cres (IZOR)', 'station', 44.9587, 14.4077, [('izor', '14')]),
    ('s:Mali Lošinj - Ćunski', 'Mali Lošinj - Ćunski', 'station', 44.566, 14.392, [('xml', 'Mali Lošinj - Ćunski'), ('metar', 'LDLO')]),
    ('a:velirat', 'Veli Rat - svjetionik', 'lighthouse', 44.152, 14.823, [('amp', 'velirat')]),
    ('a:jasenice', 'Jasenice (Maslenica)', 'station', 44.225, 15.530, [('amp', 'jasenice')]),
    ('s:Zadar', 'Zadar', 'station', 44.130, 15.206, [('amp', 'zadar'), ('xml', 'Zadar')]),
    ('s:Zadar-aerodrom', 'Zadar-aerodrom', 'station', 44.097, 15.363, [('xml', 'Zadar-aerodrom'), ('metar', 'LDZD')]),
    ('s:Šibenik', 'Šibenik', 'station', 43.728, 15.906, [('amp', 'sibenik'), ('xml', 'Šibenik')]),
    ('a:mostciov', 'Most Čiovo', 'station', 43.516, 16.252, [('amp', 'mostciov')]),
    ('s:Split-aerodrom', 'Split-aerodrom', 'station', 43.539, 16.301, [('xml', 'Split-aerodrom'), ('metar', 'LDSP')]),
    ('s:Split-Marjan', 'Split-Marjan', 'station', 43.508, 16.426, [('amp', 'split'), ('xml', 'Split-Marjan')]),
    ('i:1', 'Split - IZOR', 'station', 43.5084, 16.3881, [('izor', '1')]),
    ('i:3', 'Split - BIOS DVA (IZOR)', 'station', 43.5278, 16.4254, [('izor', '3')]),
    ('i:7', 'Stari Grad (IZOR)', 'station', 43.1810, 16.5759, [('izor', '7')]),
    ('i:8', 'Vis (IZOR)', 'station', 43.0619, 16.1842, [('izor', '8')]),
    ('m:LDSB', 'Brač-aerodrom', 'station', 43.286, 16.680, [('metar', 'LDSB')]),
    ('s:Hvar', 'Hvar', 'station', 43.171, 16.437, [('amp', 'hvar'), ('xml', 'Hvar')]),
    ('s:Komiža', 'Komiža', 'station', 43.048, 16.085, [('xml', 'Komiža')]),
    ('s:Makarska', 'Makarska', 'station', 43.288, 17.020, [('amp', 'makarska'), ('xml', 'Makarska')]),
    ('a:svjure', 'Sv. Jure (Biokovo)', 'station', 43.343, 17.054, [('amp', 'svjure')]),
    ('s:Živogošće', 'Živogošće', 'station', 43.170, 17.179, [('xml', 'Živogošće')]),
    ('s:Ploče', 'Ploče', 'station', 43.048, 17.443, [('amp', 'ploce'), ('xml', 'Ploče')]),
    ('a:deltaner', 'Delta Neretve', 'station', 43.030, 17.470, [('amp', 'deltaner')]),
    ('a:komarna', 'Komarna', 'station', 42.928, 17.535, [('amp', 'komarna')]),
    ('a:palagruz', 'Palagruža - svjetionik', 'lighthouse', 42.393, 16.255, [('amp', 'palagruz')]),
    ('i:5', 'Sobra, Mljet (IZOR)', 'station', 42.7395, 17.6200, [('izor', '5')]),
    ('s:Lastovo', 'Lastovo', 'station', 42.768, 16.900, [('amp', 'lastovo'), ('xml', 'Lastovo')]),
    ('a:mostdub', 'Most Dubrovnik', 'station', 42.664, 18.070, [('amp', 'mostdub1'), ('amp', 'mostdub2')]),
    ('s:Dubrovnik', 'Dubrovnik', 'station', 42.645, 18.085, [('amp', 'dubrovni'), ('xml', 'Dubrovnik')]),
    ('s:Dubrovnik-aerodrom', 'Dubrovnik-aerodrom', 'station', 42.563, 18.270, [('xml', 'Dubrovnik-aerodrom'), ('metar', 'LDDU')]),
    ('a:gruda', 'Gruda (Konavle)', 'station', 42.517, 18.376, [('amp', 'gruda')]),
    ('s:Prevlaka', 'Prevlaka', 'station', 42.393, 18.531, [('amp', 'prevlaka'), ('xml', 'Prevlaka')]),
]
# 7.5: Crometeo's volunteer stations by the sea (crometeo.hr, with their consent: non-commercial, source named, wind /
# pressure / temperature only, through their public API, one request at most every 30 min). The list is fixed by hand:
# no stations of the national network (the "MM" ones – not Crometeo's own) and none that come from Pljusak.
# They are private stations, often in the lee of houses, so they are only SHOWN until the comparison with the models
# says the wind there is believable (vol_ok below); models are never ranked by them.
# 7.5.1: the stations of DHMZ's new automatic network ("MM" at Crometeo) are official – they come through the same API,
# as a second source where we already have the place (dhmz_mm.json "same") and as places of their own ("new").
VOL = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'crometeo.json'), encoding='utf-8'))
VOL_IDS = {f"c:{v['id']}" for v in VOL}
REGISTRY += [(f"c:{v['id']}", v['name'], 'station', v['lat'], v['lon'], [('cro', str(v['id']))]) for v in VOL]
MM = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dhmz_mm.json'), encoding='utf-8'))
_mm = {m['at']: str(m['id']) for m in MM['same']}
REGISTRY = [(*r[:5], r[5] + [('mm', _mm[r[0]])]) if r[0] in _mm else r for r in REGISTRY]
REGISTRY += [(f"d:{m['id']}", m['name'], 'station', m['lat'], m['lon'], [('mm', str(m['id']))]) for m in MM['new']]
# MOJA 2.1 (7.4.3): every place has a zone – the models' errors differ there (coastal stations are often sheltered,
# island stations exposed, buoys and lighthouses are the open sea); mountain stations are not used for MOJA
ISLAND_IDS = {'i:14', 'i:5', 'i:7', 'i:8', 'm:LDSB', 's:Hvar', 's:Komiža', 's:Lastovo', 's:Mali Lošinj', 's:Mali Lošinj - Ćunski',
              's:Malinska', 's:Rab', 's:Rijeka-aerodrom'}
MOUNTAIN_IDS = {'a:zavizan', 'a:svjure'}
def zone_of(pid, kind):
    if pid in MOUNTAIN_IDS: return 'planina'
    return 'more' if kind in ('buoy', 'lighthouse') else 'otoci' if pid in ISLAND_IDS else 'obala'
ZONE = {r[0]: zone_of(r[0], r[2]) for r in REGISTRY}
ZONE.update({f"c:{v['id']}": v['zone'] for v in VOL})
ZONE.update({f"d:{m['id']}": m['zone'] for m in MM['new']})
# 7.4.4: models no longer in the cloud package – not scored, not ranked, not in MOJA (ICON-D2 covers only the north,
# so its score came from the north-only places and looked better than it is)
EXCLUDE_MODELS = {'dir_icon_d2'}
AMP_CODES = sorted({k for r in REGISTRY for s, k in r[5] if s == 'amp'})
METARS = sorted({k for r in REGISTRY for s, k in r[5] if s == 'metar'})
ARSO = {'koper': 'observationAms_KOPER_KAPET-IJA', 'portoroz': 'observationAms_PORTOROZ_SECOVLJE'}
# how often each source measures and after how long without news a place turns grey
STEP = {'buoy': 600, 'amp': 600, 'xml': 3600, 'metar': 1800, 'arso': 1800, 'izor': 600, 'cro': 1800, 'mm': 1800}
LIVE = {'buoy': 3 * H, 'amp': 2 * H, 'xml': 3 * H, 'metar': 2 * H, 'arso': 2 * H, 'izor': 2 * H, 'cro': 2 * H, 'mm': 2 * H}
STORE = {'buoy': 'buoys', 'amp': 'amp', 'xml': 'stations', 'metar': 'metar', 'arso': 'arso', 'izor': 'izor', 'cro': 'cro', 'mm': 'cro'}
IZOR = sorted({k for r in REGISTRY for s, k in r[5] if s == 'izor'})

LOCAL = os.environ.get('CTW_OBS_LOCAL')    # tests only: answer from saved files instead of the network
def get(url, timeout=40):
    if LOCAL:
        f = os.path.join(LOCAL, url.split('?')[0].rstrip('/').rsplit('/', 1)[-1])
        if not os.path.exists(f): raise IOError('lokalno nema ' + f)
        return open(f, 'rb').read(), os.path.getmtime(f)
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        lm = r.headers.get('Last-Modified')
        return r.read(), (email.utils.parsedate_to_datetime(lm).timestamp() if lm else None)

def num(s):
    try: return float(str(s).replace('*', 'X').strip())
    except (TypeError, ValueError): return None

def load(name, default):
    try:
        with open(os.path.join(OUT, name)) as f: return json.load(f)
    except Exception: return default

now = time.time()
hist = load('history.json', {'buoys': {}, 'stations': {}})
errors = []

# ---------------- buoys ----------------
def buoy_series(png_path, lm):
    r = BR.read(png_path)
    top, bot, left, right = r['frames']['wind']
    ncol = right - left - 1
    # last column with wind = the newest measurement; the time axis spans 3 local days from 00:00
    xs = [i for i, v in enumerate(r['series'].get('wspd', [])) if v is not None]
    if not xs: raise ValueError('nema vjetra na grafu')
    xlast = xs[-1]
    ref = lm or now
    best = None
    for back in (2, 3, 1):
        d0 = dt.datetime.fromtimestamp(ref, ZG).replace(hour=0, minute=0, second=0, microsecond=0) - dt.timedelta(days=back)
        t0 = d0.timestamp()
        span = (d0 + dt.timedelta(days=3)).timestamp() - t0      # 72 h (or 71/73 h across a clock change)
        tl = t0 + (xlast + 1.5) / (ncol + 1) * span
        if tl <= ref + 900 and (best is None or tl > best[2]): best = (t0, span, tl)
    if not best: raise ValueError('vremenska os nije prepoznata')
    t0, span, _ = best
    out = {}
    for x in range(ncol):
        t = t0 + (x + 1.5) / (ncol + 1) * span
        slot = int(round(t / 600) * 600)                         # 10-minute steps
        rec = out.setdefault(slot, {})
        for k, arr in r['series'].items():
            if x < len(arr) and arr[x] is not None: rec.setdefault(k, []).append(arr[x])
    clean = {}
    for slot, rec in out.items():
        v = {}
        for k, vals in rec.items():
            if k in ('wdir', 'vdir'):   # circular mean
                s = sum(math.sin(math.radians(a)) for a in vals); c = sum(math.cos(math.radians(a)) for a in vals)
                v[k] = round((math.degrees(math.atan2(s, c)) + 360) % 360)
            else: v[k] = sum(vals) / len(vals)
        if 'wspd' in v: v['wspd'] = round(v['wspd'] * KN, 1)
        if 'wgust' in v: v['wgust'] = round(v['wgust'] * KN, 1)
        for k in ('hs', 'hmax'):
            if k in v: v[k] = round(v[k], 2)
        for k in ('tp', 'tair', 'sst', 'pres', 'rh'):
            if k in v: v[k] = round(v[k], 2 if k == 'sst' else 1)
        # plausibility: a wrong value is dropped, never shown
        rules = {'wspd': (0, 90), 'wgust': (0, 120), 'hs': (0, 12), 'hmax': (0, 20), 'tp': (1, 20), 'tair': (-20, 45),
                 'sst': (2, 35), 'pres': (950, 1060), 'rh': (0, 101)}
        for k, (lo, hi) in rules.items():
            if k in v and not (lo <= v[k] <= hi): del v[k]
        if 'wgust' in v and 'wspd' in v and v['wgust'] < v['wspd'] - 1: del v['wgust']
        clean[str(slot)] = v
    return clean, best[2]

for bid, name, lat, lon in BUOYS:
    try:
        raw, lm = get(f'https://vrijeme.hr/plutace/plutaca-{bid}.png')
        p = os.path.join('/tmp', f'buoy-{bid}.png'); open(p, 'wb').write(raw)
        series, tlast = buoy_series(p, lm)
        h = hist['buoys'].setdefault(bid, {})
        h.update(series)
        print(f'{name}: {len(series)} mjerenja, zadnje {dt.datetime.fromtimestamp(tlast, ZG):%d.%m. %H:%M}')
    except SystemExit as e: errors.append(f'{name}: {e}'); print('!!', name, e)
    except Exception as e: errors.append(f'{name}: {e}'); print('!!', name, e)

# ---------------- coastal stations (hourly XML) ----------------
try:
    raw, _ = get('https://vrijeme.hr/hrvatska_n.xml')
    root = ET.fromstring(raw)
    d, hh = root.findtext('DatumTermin/Datum'), int(root.findtext('DatumTermin/Termin'))
    day = dt.datetime.strptime(d.strip(), '%d.%m.%Y').replace(tzinfo=ZG)
    t = int((day + dt.timedelta(hours=hh)).timestamp())
    n = 0
    for g in root.findall('Grad'):
        nm = (g.findtext('GradIme') or '').strip()
        if nm not in COAST and nm not in INLAND: continue
        P = g.find('Podatci')
        if P is None: continue
        rec = {'lat': num(g.findtext('Lat')), 'lon': num(g.findtext('Lon'))}
        sp = num(P.findtext('VjetarBrzina')); dr = (P.findtext('VjetarSmjer') or '').strip()
        if sp is not None: rec['wspd'] = round(sp * KN, 1)
        if dr in COMPASS: rec['wdir'] = COMPASS[dr]
        elif dr == 'C': rec['wdir'] = None; rec['wspd'] = 0
        pr = (P.findtext('Tlak') or '').strip()
        if pr and '*' not in pr and num(pr): rec['pres'] = num(pr)
        tt = num(P.findtext('TlakTend'))
        if tt is not None: rec['ptend'] = tt
        for k, tag in (('tair', 'Temp'), ('rh', 'Vlaga')):
            v = num(P.findtext(tag))
            if v is not None and not (k == 'rh' and v <= 0): rec[k] = v
        hist['stations'].setdefault(nm, {})[str(t)] = rec; n += 1
    print(f'Stanice: {n}, termin {d} {hh} h')
except Exception as e: errors.append(f'stanice: {e}'); print('!! stanice', e)

# ---------------- DHMZ automatic stations (10-min graphs vrijeme.hr/amp/<code>.png: wind + gusts, T, RH, station pressure) ----------------
def amp_series(png_path, lm):
    r = BR.read_amp(png_path)
    top, bot, left, right = r['frames']['wind']
    n = max(len(v) for v in r['series'].values()) if r['series'] else 0
    if not n: raise ValueError('prazan graf')
    xs = [i for i in range(n) if any(i < len(v) and v[i] is not None for v in r['series'].values())]
    if not xs: raise ValueError('prazan graf')
    ref = lm or now
    best = None
    for back in (1, 2):   # the graph shows yesterday and today (local), 00:00 at the left spine, 00:00 at the right one
        d0 = dt.datetime.fromtimestamp(ref, ZG).replace(hour=0, minute=0, second=0, microsecond=0) - dt.timedelta(days=back)
        t0 = d0.timestamp(); span = (d0 + dt.timedelta(days=2)).timestamp() - t0
        tl = t0 + (xs[-1] + 1) / (right - left) * span
        if tl <= ref + 900: best = (t0, span, tl); break
    if not best: raise ValueError('vremenska os nije prepoznata')
    t0, span, tlast = best
    slots = {}
    for i in xs:
        t = t0 + (i + 1) / (right - left) * span
        rec = slots.setdefault(int(round(t / 600) * 600), {})
        for k, arr in r['series'].items():
            if i < len(arr) and arr[i] is not None: rec.setdefault(k, []).append(float(arr[i]))
    clean = {}
    for slot, rec in slots.items():
        v = {}
        for k, vals in rec.items():
            if k == 'wdir':
                s = sum(math.sin(math.radians(a)) for a in vals); c = sum(math.cos(math.radians(a)) for a in vals)
                v[k] = round((math.degrees(math.atan2(s, c)) + 360) % 360)
            else: v[k] = sum(vals) / len(vals)
        if 'wspd' in v: v['wspd'] = round(max(0, v['wspd']) * KN, 1)
        if 'wgust' in v: v['wgust'] = round(max(0, v['wgust']) * KN, 1)
        if 'pres' in v: v['pst'] = round(v.pop('pres'), 1)      # pressure AT the station (not reduced to sea level)
        for k in ('tair', 'rh'):
            if k in v: v[k] = round(v[k], 1)
        for k, (lo, hi) in {'wspd': (0, 120), 'wgust': (0, 160), 'tair': (-30, 45), 'pst': (750, 1060), 'rh': (0, 101)}.items():
            if k in v and not (lo <= v[k] <= hi): del v[k]
        if 'wgust' in v and 'wspd' in v and v['wgust'] < v['wspd'] - 1: del v['wspd']   # a misread mean (the gust line is thicker and reliable)
        if 'wdir' in v and 'wspd' not in v and 'wgust' not in v: del v['wdir']
        if v: clean[str(slot)] = v
    return clean, tlast

hist.setdefault('amp', {})
for code in AMP_CODES:
    try:
        raw, lm = get(f'https://vrijeme.hr/amp/{code}.png')
        p = os.path.join('/tmp', f'amp-{code}.png'); open(p, 'wb').write(raw)
        series, tlast = amp_series(p, lm)
        hist['amp'].setdefault(code, {}).update(series)
        print(f'amp {code}: {len(series)} mjerenja, zadnje {dt.datetime.fromtimestamp(tlast, ZG):%d.%m. %H:%M}')
    except SystemExit as e: errors.append(f'amp {code}: {e}'); print('!! amp', code, e)
    except Exception as e: errors.append(f'amp {code}: {e}'); print('!! amp', code, e)

def magnus_rh(t, td):
    if t is None or td is None: return None
    a, b = 17.625, 243.04
    return round(100 * math.exp(a * td / (b + td) - a * t / (b + t)))

# ---------------- METAR (airports, every 30 min: wind, gusts, QNH, T/Td) ----------------
hist.setdefault('metar', {})
try:
    raw, _ = get('https://aviationweather.gov/api/data/metar?ids=' + ','.join(METARS) + '&format=json&hours=6')
    n = 0
    for m in json.loads(raw):
        icao, t = m.get('icaoId'), m.get('obsTime')
        if icao not in METARS or not t: continue
        rec = {}
        if m.get('wspd') is not None: rec['wspd'] = round(float(m['wspd']), 1)
        if isinstance(m.get('wdir'), (int, float)): rec['wdir'] = int(m['wdir'])
        if m.get('wgst'): rec['wgust'] = round(float(m['wgst']), 1)
        if m.get('altim'): rec['pres'] = round(float(m['altim']), 1)
        if m.get('temp') is not None: rec['tair'] = float(m['temp'])
        rh = magnus_rh(m.get('temp'), m.get('dewp'))
        if rh is not None: rec['rh'] = rh
        hist['metar'].setdefault(icao, {})[str(int(t))] = rec; n += 1
    print(f'METAR: {n} izvješća')
except Exception as e: errors.append(f'METAR: {e}'); print('!! METAR', e)

# ---------------- ARSO (Slovenian coast, every 30 min) ----------------
hist.setdefault('arso', {})
for aid, fname in ARSO.items():
    try:
        raw, _ = get(f'https://meteo.arso.gov.si/uploads/probase/www/observ/surface/text/sl/{fname}_latest.xml')
        md = ET.fromstring(raw).find('metData')
        tx = md.findtext('tsValid_issued_RFC822')
        t = int(email.utils.parsedate_to_datetime(tx).timestamp())
        rec = {}
        sp, gu, dr = num(md.findtext('ffavg_val')), num(md.findtext('ffmax_val')), num(md.findtext('ddavg_val'))
        if sp is not None: rec['wspd'] = round(sp * KN, 1)
        if gu is not None: rec['wgust'] = round(gu * KN, 1)
        if dr is not None: rec['wdir'] = int(dr)
        for k, tag in (('pres', 'msl'), ('tair', 't'), ('rh', 'rh')):
            v = num(md.findtext(tag))
            if v is not None: rec[k] = v
        hist['arso'].setdefault(aid, {})[str(t)] = rec
        print(f'ARSO {aid}: {dt.datetime.fromtimestamp(t, ZG):%d.%m. %H:%M}', rec)
    except Exception as e: errors.append(f'ARSO {aid}: {e}'); print('!! ARSO', aid, e)

# ---------------- IZOR (Institute of Oceanography and Fisheries, Split) real-time stations, every 5–10 min ----------------
hist.setdefault('izor', {})
for iid in IZOR:
    try:
        raw, _ = get(f'http://faust.izor.hr/autodatapub/postaja_json_r?p_pos_id={iid}&jezik=&p_grupa=')
        rows = json.loads(raw)
        when = next((r['Vrijednost'] for r in rows if r.get('par_id') == 0), None)
        t = int(dt.datetime.strptime(when, '%d.%m.%y %H:%M').replace(tzinfo=ZG).timestamp())
        val_ = {r.get('par_id'): r.get('Vrijednost') for r in rows}
        rec = {}
        if isinstance(val_.get(6), (int, float)): rec['wspd'] = round(val_[6] * KN, 1)
        if isinstance(val_.get(10), (int, float)): rec['wdir'] = round(val_[10])
        for k, pid_ in (('tair', 1), ('rh', 3), ('pres', 5)):
            if isinstance(val_.get(pid_), (int, float)): rec[k] = val_[pid_]
        if rec: hist['izor'].setdefault(iid, {})[str(t)] = rec
        print(f'IZOR {iid}: {dt.datetime.fromtimestamp(t, ZG):%d.%m.%Y %H:%M}', rec)
    except Exception as e: errors.append(f'IZOR {iid}: {e}'); print('!! IZOR', iid, e)

# ---------------- Crometeo volunteer stations (public API, one request for all, every ~10 min; their consent covers it) ----------------
hist.setdefault('cro', {}); cro_meta = hist.setdefault('cro_meta', {})
CRO_API = 'https://crometeo.hr/api/v1/'
def cro_get(path):
    if LOCAL: return json.loads(get(CRO_API + path)[0])
    req = urllib.request.Request(CRO_API + path, headers={**UA, 'Accept-Encoding': 'gzip'})
    with urllib.request.urlopen(req, timeout=40) as r:
        b = r.read(); return json.loads(gzip.decompress(b) if r.headers.get('Content-Encoding') == 'gzip' else b)
if now - hist.get('cro_t', 0) >= 8 * 60:
    try:
        hist['cro_t'] = int(now); want = {k for r in REGISTRY for s, k in r[5] if s in ('cro', 'mm')}; n = 0
        for r in cro_get('latest'):
            sid = str(r.get('station_id'))
            if sid not in want or not r.get('timestamp') or r.get('wind_speed') is None: continue
            t = int(dt.datetime.fromisoformat(r['timestamp'].replace('Z', '+00:00')).timestamp())
            if not now - 3 * H <= t <= now + 900: continue
            rec = {'wspd': round(r['wind_speed'] / 1.852, 1)}
            if r.get('wind_gusts') is not None and r['wind_gusts'] >= r['wind_speed']: rec['wgust'] = round(r['wind_gusts'] / 1.852, 1)
            if r.get('wind_direction') is not None: rec['wdir'] = round(r['wind_direction']) % 360
            if r.get('pressure') is not None: rec['pres'] = round(r['pressure'], 1)
            if r.get('temperature') is not None: rec['tair'] = r['temperature']
            hist['cro'].setdefault(sid, {})[str(t)] = rec; n += 1
        print(f'Crometeo: {n} od {len(want)} postaja')
        # their own quality marks, each station once a day, a few in every run
        for sid in sorted((x for x in want if now - cro_meta.get(x, {}).get('t', 0) > 24 * H), key=lambda x: cro_meta.get(x, {}).get('t', 0))[:8]:
            try:
                m = cro_get('stations/' + sid)
                cro_meta[sid] = {'t': int(now), 'tier': m.get('quality_tier'), 'up': m.get('uptime_30d'), 'gone': bool(m.get('merged_into')),
                                 'bad': any('wind' in json.dumps(x).lower() for x in m.get('sensor_issues') or [])}
            except urllib.error.HTTPError as e:
                if e.code == 404: cro_meta[sid] = {'t': int(now), 'gone': True}
            time.sleep(0.4)
    except Exception as e: errors.append(f'Crometeo: {e}'); print('!! Crometeo', e)
def cro_usable(sid):
    m = cro_meta.get(sid, {})
    return not m.get('gone') and not m.get('bad') and m.get('tier') not in ('low', 'excluded') and (m.get('up') is None or m['up'] >= 50)

# ---------------- DHMZ sea temperature (more_n.xml: a few readings a day) ----------------
SEA = {'Crikvenica': 's:Crikvenica', 'Dubrovnik': 's:Dubrovnik', 'Komiža': 's:Komiža', 'Mali Losinj': 's:Mali Lošinj', 'Malinska': 's:Malinska',
       'Opatija': 's:Opatija', 'Pula': 's:Pula-aerodrom', 'Rab': 's:Rab', 'Rovinj-Sv.Ivan n/p': 's:Sv. Ivan na pučini - svjetionik',
       'Šibenik': 's:Šibenik', 'Zadar': 's:Zadar', 'Split': 's:Split-Marjan', 'Hvar': 's:Hvar', 'Lastovo': 's:Lastovo'}
hist.setdefault('sea', {})
try:
    raw, _ = get('https://vrijeme.hr/more_n.xml')
    root = ET.fromstring(raw)
    day = dt.datetime.strptime(root.findtext('Datum').strip(), '%d.%m.%Y').replace(tzinfo=ZG)
    rows = root.findall('Podatci')
    hours = [int(x.text) for x in rows[0].findall('Termin')]
    n = 0
    for r in rows[1:]:
        pid = SEA.get((r.findtext('Postaja') or '').strip())
        if not pid: continue
        for hh, x in zip(hours, r.findall('Termin')):
            v = num(x.text)
            if v is not None and 2 <= v <= 35:
                hist['sea'].setdefault(pid, {})[str(int((day + dt.timedelta(hours=hh)).timestamp()))] = {'sst': v}; n += 1
    print(f'Temperatura mora: {n} mjerenja')
except Exception as e: errors.append(f'temperatura mora: {e}'); print('!! temperatura mora', e)

# the last time every source answered – kept beyond the 7 days, so a place silent for months can still say since when
seen_feed = hist.setdefault('seen_feed', {})
for src, store in (('buoy', 'buoys'), ('xml', 'stations'), ('amp', 'amp'), ('metar', 'metar'), ('arso', 'arso'), ('izor', 'izor'), ('cro', 'cro'), ('mm', 'cro')):
    for key, ser in hist.get(store, {}).items():
        ts = [int(t) for t, v in ser.items() if v and int(t) <= now + 900]
        if ts: seen_feed[f'{src}:{key}'] = max(seen_feed.get(f'{src}:{key}', 0), max(ts))

# keep 7 days
cut = now - 7 * 24 * H
for grp in ('buoys', 'stations', 'amp', 'metar', 'arso', 'sea', 'izor', 'cro'):
    for k in list(hist.get(grp, {})):
        # 10-minute values: all of the last 24 h, older ones every 30 min (enough for scoring and the 72 h graphs)
        hist[grp][k] = {t: v for t, v in hist[grp][k].items() if int(t) >= cut and (grp != 'amp' or int(t) >= now - 24 * H or int(t) % 1800 == 0)}

# ---------------- now + signals ----------------
def last(series, maxage=3 * H):
    ts = sorted((int(t) for t in series), reverse=True)
    for t in ts:
        if now - t <= maxage and series[str(t)].get('wspd') is not None: return t, series[str(t)]
    return None, None

def at(series, t, tol=1800, key=None):
    best = None
    for s, v in series.items():
        s = int(s)
        if abs(s - t) <= tol and (key is None or v.get(key) is not None) and (best is None or abs(s - t) < abs(best[0] - t)): best = (s, v)
    return best[1] if best else None

def latest_each(series, t, back=90 * 60):
    """newest value of every quantity within the last 90 min before t (waves come every 30 min, wind every 10)"""
    v = {}
    for s in sorted((int(x) for x in series), reverse=True):
        if s > t or t - s > back: continue
        for k, x in series[str(s)].items():
            if x is not None and k not in v: v[k] = x
    return v

def feed_series(src, key):
    if src in ('cro', 'mm') and not cro_usable(key): return {}
    return hist.get(STORE[src], {}).get(key, {})

def newest(s, need=None):
    for t in sorted((int(x) for x in s), reverse=True):
        r = s[str(t)]
        if not r or t > now + 900: continue
        if need is None or any(r.get(k) is not None for k in need): return t, r
    return None, None

# is the wind at a volunteer station believable? The last 14 days against the middle of the models (their forecasts for the
# next 12 h): the strength must be comparable and the direction must agree – a sheltered garden fails both
vol_fit = hist.setdefault('vol', {})          # place → day → [n, Σ measured, Σ models, Σ direction error, n direction]
def vol_sum(pid): return [sum(x) for x in zip(*vol_fit.get(pid, {}).values())] or [0] * 5
def vol_ok(pid):
    n, sm, sf, sd, nd = vol_sum(pid)
    return n >= 48 and nd >= 16 and sf > 0 and 0.6 <= sm / sf <= 1.6 and sd / nd <= 40

seen = hist.setdefault('seen', {})          # place → last time anything was measured there (kept beyond the 7 days)
places = []
for pid, name, kind, lat, lon, feeds in REGISTRY:
    if pid in VOL_IDS and not cro_usable(pid[2:]): continue   # Crometeo itself marks the wind sensor as faulty, or the station is gone
    cand = []                                # (t, src, key, record) – newest record with wind of every source
    for src, key in feeds:
        t, r = newest(feed_series(src, key), ('wspd', 'wgust', 'wdir'))
        if t: cand.append((t, src, key, r))
    anyt = [newest(feed_series(s, k))[0] for s, k in feeds]
    anyt = [t for t in anyt if t]
    anyt += [seen_feed[f'{s_}:{k_}'] for s_, k_ in feeds if f'{s_}:{k_}' in seen_feed]
    if anyt: seen[pid] = max(seen.get(pid, 0), max(anyt))
    pl = {'id': pid, 'name': name, 'kind': kind, 'zone': ZONE[pid], 'lat': lat, 'lon': lon, 'h': 3 if kind == 'buoy' else 10,
          'src': [s + ':' + k for s, k in feeds]}
    if pid in VOL_IDS:
        pl['vol'] = True
        if vol_ok(pid): pl['ok'] = True
    live = [c for c in cand if now - c[0] <= LIVE[c[1]]]
    if not live:
        # nobody answers: the place stays on the map, grey, with the last time it was heard from
        pl['off'] = True; pl['seen'] = seen.get(pid)
        if cand:
            t, src, key, r = max(cand, key=lambda c: c[0])
            pl['t'] = t; pl.update({k: r[k] for k in ('wspd', 'wgust', 'wdir') if r.get(k) is not None})
        places.append(pl); continue
    # the freshest wind wins; at equal age the 10-minute graph (it has gusts) before the hourly XML
    order = {'amp': 0, 'buoy': 1, 'izor': 2, 'arso': 3, 'metar': 4, 'xml': 5, 'mm': 0.5, 'cro': 6}
    t, src, key, _ = max(live, key=lambda c: (c[0] // 600, -order[c[1]]))
    s = feed_series(src, key)
    v = latest_each(s, t) if src in ('buoy', 'amp') else dict(s[str(t)])
    if src == 'mm' and len(feeds) > 1: v.pop('pres', None)     # its pressure is only roughly brought to sea level – DHMZ's own is better
    pl.update({'t': t, 'by': src, 'stale': now - t > 2 * STEP[src] + 1800})
    for k, x in v.items():
        if x is not None and k not in ('lat', 'lon', 'ptend'): pl[k] = x
    # what the winning source lacks, the others fill in (sea-level pressure from XML/METAR/ARSO, humidity, …)
    for src2, key2 in feeds:
        if (src2, key2) == (src, key): continue
        t2, r2 = newest(feed_series(src2, key2))
        if not t2 or now - t2 > LIVE[src2]: continue
        for k in ('pres', 'tair', 'rh', 'wgust', 'sst'):
            if pl.get(k) is None and r2.get(k) is not None and (k != 'wgust' or abs(t2 - t) <= 1800): pl[k] = r2[k]
        if 'ptend' in r2 and 'dp3' not in pl: pl['dp3'] = r2['ptend']
    # tendencies from the winning source's own history (10-minute graphs: pressure at the station is fine for a change)
    pk = 'pres' if any(r.get('pres') is not None for r in s.values()) else 'pst'
    old3 = at(s, t - 3 * H, key=pk); old1 = at(s, t - H, key='tair'); old3h = at(s, t - 3 * H, key='rh')
    if old3 and v.get(pk) is not None and src != 'xml': pl['dp3'] = round(v[pk] - old3[pk], 1)
    if src == 'xml' and v.get('ptend') is not None: pl['dp3'] = v['ptend']
    if old1 and v.get('tair') is not None: pl['dT1'] = round(v['tair'] - old1['tair'], 1)
    if old3h and v.get('rh') is not None: pl['drh3'] = round(v['rh'] - old3h['rh'])
    pl.pop('pst', None)
    places.append(pl)
# sea temperature: changes slowly – the newest reading of the last 24 h
for pl in places:
    if pl.get('sst') is not None: continue
    t, r = newest(hist['sea'].get(pl['id'], {}))
    if t and now - t <= 24 * H: pl['sst'] = r['sst']; pl['sst_t'] = t
live_places = [p for p in places if not p.get('off')]
# private barometers are rarely set to sea level: the pressure of a volunteer station is kept only next to the official ones
offp = [p for p in live_places if p.get('by') not in ('cro', 'mm') and p.get('pres') is not None]
for p in live_places:
    if p.get('by') not in ('cro', 'mm') or p.get('pres') is None: continue
    q = sorted(offp, key=lambda o: math.hypot(o['lat'] - p['lat'], (o['lon'] - p['lon']) * .72))[:3]
    if not q or abs(p['pres'] - sorted(o['pres'] for o in q)[len(q) // 2]) > 2.5: p.pop('pres', None); p['pbad'] = True
print(f'Mjesta: {len(live_places)} javlja se, {len(places) - len(live_places)} ne javlja se:',
      ', '.join(f"{p['name']} (od {dt.datetime.fromtimestamp(p['seen'], ZG):%d.%m. %H:%M})" if p.get('seen') else p['name'] for p in places if p.get('off')))

P = {p['name']: p for p in live_places if not p.get('vol')}
def pres(names):
    vals = [P[n]['pres'] for n in names if n in P and P[n].get('pres')]
    return sum(vals) / len(vals) if vals else None
inland = [hist['stations'][n] for n in INLAND if n in hist['stations']]
inl = [last(s, 3 * H)[1] for s in inland]; inl = [v['pres'] for v in inl if v and v.get('pres')]
pin = sum(inl) / len(inl) if inl else None
signals = []
def sig(level, title, text, where=None): signals.append({'level': level, 'title': title, 'text': text, **({'where': where} if where else {})})

# bura: high pressure behind the Velebit/Dinarides against the coast
for zone, coast in (('Kvarner', ['Senj', 'Rijeka', 'Rab', 'Crikvenica']), ('srednji Jadran', ['Zadar', 'Šibenik', 'Split-Marjan'])):
    pc = pres(coast)
    if pin and pc:
        dpb = pin - pc
        if dpb >= 4: sig('jako' if dpb >= 8 else 'umjereno', f'Gradijent za buru – {zone}', f'Tlak u unutrašnjosti {dpb:.1f} hPa viši nego na obali: uvjeti za buru ({"jaku" if dpb >= 8 else "umjerenu"}).', zone)
# jugo: low pressure in the north against the south
pn, ps = pres(['Kvarner', 'Rijeka', 'Senj', 'Pula-aerodrom']), pres(['Molunat', 'Dubrovnik', 'Lastovo', 'Palagruža'])
if pn and ps:
    dj = ps - pn
    if dj >= 4: sig('jako' if dj >= 8 else 'umjereno', 'Gradijent za jugo', f'Tlak na jugu {dj:.1f} hPa viši nego na sjeveru Jadrana: uvjeti za jugo ({"jako" if dj >= 8 else "umjereno"}).')
for p in P.values():
    if p.get('dp3') is not None and p['dp3'] <= -3: sig('jako' if p['dp3'] <= -5 else 'umjereno', f'Pad tlaka – {p["name"]}', f'{p["dp3"]:+.1f} hPa u 3 h: vjetar jača ili dolazi fronta.', p['name'])
    if p.get('dp3') is not None and p['dp3'] >= 3: sig('umjereno', f'Skok tlaka – {p["name"]}', f'{p["dp3"]:+.1f} hPa u 3 h: moguć okret i bura iza fronte.', p['name'])
    if p.get('dT1') is not None and p['dT1'] <= -3: sig('jako', f'Nagli pad temperature – {p["name"]}', f'{p["dT1"]:+.1f} °C u 1 h' + (' uz sjeverni vjetar: prodor bure.' if p.get('wdir') is not None and (p['wdir'] >= 315 or p['wdir'] <= 70) else ': prolaz fronte ili hladni prodor.'), p['name'])
    if p.get('drh3') is not None and p['drh3'] >= 15 and p.get('wdir') is not None and 100 <= p['wdir'] <= 200: sig('umjereno', f'Vlaga raste uz SE – {p["name"]}', f'+{p["drh3"]} % u 3 h uz jugoistočnjak: jugo se razvija.', p['name'])
# a wind spreading along the coast: strong NE in the north, not yet in the south (bura) – and the other way for jugo
def strong(names, lo, hi, kn=20):
    return [n for n in names if n in P and P[n].get('wspd', 0) >= kn and P[n].get('wdir') is not None and (lo <= P[n]['wdir'] <= hi if lo < hi else (P[n]['wdir'] >= lo or P[n]['wdir'] <= hi))]
north, south = ['Kvarner', 'Senj', 'Rab', 'Rijeka', 'Porer - svjetionik'], ['Blitvenica', 'Šibenik', 'Split-Marjan', 'Viški kanal', 'Hvar', 'Palagruža']
bn, bs = strong(north, 20, 80), strong(south, 20, 80)
if bn and not bs: sig('umjereno', 'Bura na sjeveru, jug je još nema', f'Jaka bura mjeri se na: {", ".join(bn)}. Južnije još ne – može se proširiti niz obalu.')
jn, js = strong(south + ['Molunat', 'Lastovo', 'Dubrovnik'], 100, 170), strong(north, 100, 170)
if jn and not js: sig('umjereno', 'Jugo na jugu, sjever ga još nema', f'Jako jugo mjeri se na: {", ".join(jn)}. Na sjeveru još ne – širi se prema Kvarneru.')

# ---------------- scoring the models against the measurements ----------------
# every cloud package publishes the models' wind at these places for the next 48 h (data/models/points.json); we keep
# them for 3 days and, as the measurements come in, add each model's error to hourly totals (kept 8 days):
# speed error = model − measured (buoys brought from 3 m to 10 m), split by how far ahead the forecast was made
U3_10 = 1.12
fc = hist.setdefault('fc', {})
try:
    raw, _ = get('https://clockwork-75.github.io/Clock-the-wind/data/models/points.json?t=%d' % int(now))
    pts = json.loads(raw)
    if str(pts['created']) not in fc: fc[str(pts['created'])] = pts; print('nova prognoza za ocjenu:', dt.datetime.fromtimestamp(pts['created'] / 1000, ZG))
except Exception as e: print('!! točke prognoze', e)
for k in list(fc):
    if int(k) / 1000 < now - 4 * 24 * H: del fc[k]   # a forecast is scored up to 72 h after it was made
agg = hist.setdefault('score', {})        # hour → model → lead bin → [sum |e|, sum e, n]
done = set(hist.setdefault('scored', []))
FEEDS = {r[0]: r[5] for r in REGISTRY}
BINS = (('0-12', 0, 12), ('12-24', 12, 24), ('24-48', 24, 48), ('48-72', 48, 73))
def measured(pid, t):
    """measured wind at the full hour t as a vector (u, v toward which it blows, kn) + speed; buoys brought from 3 m to 10 m.
    Every source of the place is tried: 10-minute value at the hour first, then hourly XML, then the nearest METAR/ARSO."""
    for src, key in sorted(FEEDS.get(pid, []), key=lambda f: {'amp': 0, 'buoy': 1, 'xml': 2, 'izor': 3, 'arso': 4, 'metar': 5, 'mm': 2.5, 'cro': 6}[f[0]]):
        s = feed_series(src, key)
        v = s.get(str(t)) if src in ('amp', 'buoy', 'xml') else at(s, t, tol=20 * 60, key='wspd')
        if not v or v.get('wspd') is None: continue
        sp = v['wspd'] * (U3_10 if src == 'buoy' else 1)
        if sp < 0.5: return (0.0, 0.0, 0.0)
        if v.get('wdir') is None: continue
        a = math.radians(v['wdir'])          # direction the wind comes FROM
        return (-sp * math.sin(a), -sp * math.cos(a), sp)
    return None
def ang(a, b): d = abs(a - b) % 360; return 360 - d if d > 180 else d
def frm(u, v): return (math.degrees(math.atan2(-u, -v)) + 360) % 360
# score2: hour → model → lead bin → [Σ vector error, Σ speed error, Σ |speed error|, n, Σ direction error, n dir]
agg2 = hist.setdefault('score2', {})
verif = load('verif.json', {})
# MOJA 2.1 learning: day → zone → model → [n, Σ forecast speed, Σ measured speed, Σ fc², Σ fc·meas, Σ vector error] (90 days)
mos = load('mos.json', {})
def mos_add(t, pid, mid, fu, fv, m):
    z = ZONE.get(pid)
    if not z or z == 'planina' or pid in VOL_IDS or mid == 'moja' or mid in EXCLUDE_MODELS: return
    fs = math.hypot(fu, fv)
    a = mos.setdefault(dt.datetime.fromtimestamp(t, ZG).strftime('%Y-%m-%d'), {}).setdefault(z, {}).setdefault(mid, [0, 0, 0, 0, 0, 0])
    a[0] += 1; a[1] += fs; a[2] += m[2]; a[3] += fs * fs; a[4] += fs * m[2]; a[5] += math.hypot(fu - m[0], fv - m[1])
if not mos:   # first run: learn at once from every stored forecast (up to 4 days) instead of waiting for new ones
    for created, P_ in sorted(fc.items()):
        if not P_.get('uv') or 'moja' in P_.get('models', {}): continue
        t0_ = P_['t0'] // 1000
        for k in range(len(next(iter(P_['models'].values())))):
            t = t0_ + k * H; lead = (t * 1000 - int(created)) / 3600000
            if t > now or lead < 0 or lead >= 73: continue
            for j, pid in enumerate(P_['places']):
                if f'{created}|{pid}|{t}' not in done: continue   # only what is already scored – the rest is learned below as it is scored
                m = measured(pid, t)
                if m is None: continue
                for mid, rows in P_['models'].items():
                    f = rows[k][j]
                    if f: mos_add(t, pid, mid, f[0], f[1], m)
    print('MOJA 2.1: početno učenje iz spremljenih prognoza –', sum(x[0] for d in mos.values() for z in d.values() for x in z.values()), 'parova')
for created, P_ in sorted(fc.items()):
    if not P_.get('uv'): continue          # old packages without direction: not scored
    t0 = P_['t0'] // 1000
    for k in range(len(next(iter(P_['models'].values())))):
        t = t0 + k * H
        if t > now - 25 * 60: break   # scored once, when also the slower sources have reported that hour
        lead = (t * 1000 - int(created)) / 3600000
        if lead < 0: continue
        b = next((n for n, lo, hi in BINS if lo <= lead < hi), None)
        if not b: continue
        for j, pid in enumerate(P_['places']):
            key = f'{created}|{pid}|{t}'
            if key in done or pid in VOL_IDS and b != '0-12': continue
            m = measured(pid, t)
            if m is None: continue
            done.add(key)
            if pid in VOL_IDS:                   # a volunteer station never ranks the models – the models judge it
                fs_ = [rows[k][j] for mid, rows in P_['models'].items() if mid != 'moja' and mid not in EXCLUDE_MODELS and rows[k][j]]
                if len(fs_) < 3: continue
                sp_ = sorted(math.hypot(*f) for f in fs_)[len(fs_) // 2]; mu_, mv_ = sum(f[0] for f in fs_) / len(fs_), sum(f[1] for f in fs_) / len(fs_)
                vd = vol_fit.setdefault(pid, {}).setdefault(dt.datetime.fromtimestamp(t, ZG).strftime('%Y-%m-%d'), [0] * 5)
                vd[0] += 1; vd[1] = round(vd[1] + m[2], 1); vd[2] = round(vd[2] + sp_, 1)
                if m[2] >= 4 and math.hypot(mu_, mv_) >= 5: vd[3] = round(vd[3] + ang(frm(mu_, mv_), frm(m[0], m[1])), 1); vd[4] += 1
                continue
            for mid, rows in P_['models'].items():
                if mid in EXCLUDE_MODELS: continue
                f = rows[k][j]
                if not f: continue
                fu, fv = f; fs = math.hypot(fu, fv)
                c = agg2.setdefault(str(t), {}).setdefault(mid, {}).setdefault(b, [0, 0, 0, 0, 0, 0])
                c[0] += math.hypot(fu - m[0], fv - m[1]); c[1] += fs - m[2]; c[2] += abs(fs - m[2]); c[3] += 1
                # for the analysis (where and when MOJA or a model was right): day → place → lead bin → model → [Σ vector, Σ speed, n]
                vd = verif.setdefault(dt.datetime.fromtimestamp(t, ZG).strftime('%Y-%m-%d'), {}).setdefault(pid, {}).setdefault(b, {}).setdefault(mid, [0, 0, 0])
                vd[0] = round(vd[0] + math.hypot(fu - m[0], fv - m[1]), 1); vd[1] = round(vd[1] + fs - m[2], 1); vd[2] += 1
                mos_add(t, pid, mid, fu, fv, m)
                if fs >= 5 and m[2] >= 5: c[4] += ang(frm(fu, fv), frm(m[0], m[1])); c[5] += 1
hist.pop('score', None)
for d14 in [(dt.datetime.fromtimestamp(now, ZG) - dt.timedelta(days=14)).strftime('%Y-%m-%d')]:
    for pid in list(vol_fit):
        vol_fit[pid] = {d: v for d, v in vol_fit[pid].items() if d >= d14}
        if pid not in VOL_IDS or not vol_fit[pid]: del vol_fit[pid]
print('Crometeo, vjerodostojan vjetar:', sum(vol_ok(p) for p in VOL_IDS), 'od', len(VOL_IDS))
for t in list(agg2):
    if int(t) < now - 90 * 24 * H: del agg2[t]   # 90 days of scores (small: hourly totals)
hist['scored'] = [k for k in done if int(k.rsplit('|', 1)[1]) >= now - 5 * 24 * H]
def skill(hours, bins=None):
    tot = {}
    for t, mm in agg2.items():
        if int(t) < now - hours * H: continue
        for mid, bb in mm.items():
            for b, c in bb.items():
                if bins and b not in bins: continue
                x = tot.setdefault(mid, [0] * 6)
                for i_ in range(6): x[i_] += c[i_]
    out = []
    for m, (sv, se, sa, n, sd, nd) in tot.items():
        if n < 20 or m in EXCLUDE_MODELS: continue
        out.append({'id': m, 'mae': round(sv / n, 2), 'spd': round(sa / n, 2), 'bias': round(se / n, 2), 'dir': round(sd / nd) if nd >= 10 else None, 'n': n})
    return sorted(out, key=lambda r: r['mae'])   # ranked by the vector error: speed and direction together
SKILL = {'24h': skill(24), '72h': skill(72), '7d': skill(7 * 24), '7d_0-12': skill(7 * 24, ['0-12']), '7d_24-48': skill(7 * 24, ['24-48']),
         '7d_48-72': skill(7 * 24, ['48-72']), '30d': skill(30 * 24), '30d_0-12': skill(30 * 24, ['0-12']), '30d_24-48': skill(30 * 24, ['24-48']),
         '30d_48-72': skill(30 * 24, ['48-72']), '90d': skill(90 * 24)}
# ---------------- MOJA 2.1: what the models' wind really is, per zone (learned from the last 30 days) ----------------
# measured speed = a + b · model speed (least squares; b kept in 0.5…1.8), and the model's vector error for its weight
for d_ in [d_ for d_ in mos if d_ < (dt.datetime.fromtimestamp(now, ZG) - dt.timedelta(days=90)).strftime('%Y-%m-%d')]: del mos[d_]
for zs in mos.values():
    for mm in zs.values():
        for a_ in mm.values(): a_[1:] = [round(x, 1) for x in a_[1:]]
json.dump(mos, open(os.path.join(OUT, 'mos.json'), 'w'), separators=(',', ':'))
def moja2_fit(days=30):
    cut = (dt.datetime.fromtimestamp(now, ZG) - dt.timedelta(days=days)).strftime('%Y-%m-%d')
    acc = {}
    for d_, zs in mos.items():
        if d_ < cut: continue
        for z, mm in zs.items():
            for mid, a_ in mm.items():
                if mid in EXCLUDE_MODELS: continue
                for key in (z, '*'):
                    x = acc.setdefault(key, {}).setdefault(mid, [0.0] * 6)
                    for i_ in range(6): x[i_] += a_[i_]
    fit = {}
    for z, mm in acc.items():
        for mid, (n, sx, sy, sxx, sxy, se) in mm.items():
            if n < 60: continue
            den = n * sxx - sx * sx
            b_ = (n * sxy - sx * sy) / den if den > 1e-6 else 1.0
            b_ = max(0.5, min(1.8, b_)); a_ = (sy - b_ * sx) / n
            fit.setdefault(z, {})[mid] = [round(a_, 2), round(b_, 3), round(se / n, 2), int(n)]
    return fit, len([d_ for d_ in mos if d_ >= cut])
_fit, _days = moja2_fit()
MOJA2 = {'v': '2.1', 'fit': _fit, 'dir': {r['id']: r['dir'] for r in SKILL['30d'] if r.get('dir')}, 'pw': 6, 'landKm': 8, 'days': _days}
print('MOJA 2.1 ispravci:', {z: {m: v[:2] for m, v in mm.items()} for z, mm in _fit.items() if z != '*'} or 'još premalo podataka')
print('Rang modela 24 h (vektorska greška):', ', '.join(f"{r['id']} ±{r['mae']} (smjer ±{r['dir']}°)" for r in SKILL['24h']) or 'još nema dovoljno podataka')

# ---------------- MOJA on the server: the same recipe as in the app, at the measurement places, so it is scored like a model ----------------
# Made at most every 3 h from the newest package's models at the places; only hours AFTER now are kept (the hour whose
# measurements pulled it can never score it). From the next runs on it is scored with every other model (id 'moja').
def moja_issue():
    pk = [k for k, v in fc.items() if v.get('uv') and 'moja' not in v.get('models', {})]
    if not pk: return None
    P0 = fc[max(pk, key=int)]
    t0 = P0['t0'] // 1000; ids = P0['places']; M = P0['models']; nK = len(next(iter(M.values())))
    k_now = int((now - t0) // H)
    if k_now < 0 or k_now >= nK: return None
    meas = {}
    for p in live_places:
        if p['id'] not in ids or p.get('wspd') is None or p.get('vol') and not p.get('ok'): continue
        sp = p['wspd'] * (U3_10 if p.get('h') == 3 else 1)
        if sp < 0.5: meas[p['id']] = (0.0, 0.0, 0.0, None, p['lat'], p['lon']); continue
        if p.get('wdir') is None: continue
        a = math.radians(p['wdir']); meas[p['id']] = (-sp * math.sin(a), -sp * math.cos(a), sp, p['wdir'], p['lat'], p['lon'])
    if len(meas) < 4: return None
    sk = lambda key, mid: next((r['mae'] for r in SKILL.get(key, []) if r['id'] == mid and r['n'] >= 40), None)
    st = []
    for mid, rows in M.items():
        if mid == 'moja' or mid in EXCLUDE_MODELS: continue
        n = ve = sm = sx = ds = dc = nd = 0
        for j, pid in enumerate(ids):
            m = meas.get(pid); f = rows[k_now][j]
            if not m or not f: continue
            fs = math.hypot(*f); n += 1; ve += math.hypot(f[0] - m[0], f[1] - m[1]); sm += fs; sx += m[2]
            if m[3] is not None and fs >= 5 and m[2] >= 5:
                d = (frm(*f) - m[3] + 540) % 360 - 180; ds += math.sin(math.radians(d)); dc += math.cos(math.radians(d)); nd += 1
        if n < 4: continue
        bias = max(-40, min(40, math.degrees(math.atan2(ds, dc)))) if nd >= 4 and math.hypot(ds, dc) / nd > 0.6 else 0
        long = sk('24h', mid) or sk('72h', mid); mae = 0.5 * ve / n + 0.5 * long if long else ve / n
        short = sk('7d_0-12', mid); l24 = sk('7d_24-48', mid); l48 = sk('7d_48-72', mid)
        st.append({'id': mid, 'rows': rows, 'bias': bias, 'ratio': max(0.6, min(1.6, sx / max(1, sm))),
                   'm': [0.5 * mae + 0.5 * short if short else mae, None, l24 or mae, l48 or l24 or mae]})
    if not st: return None
    def weights(lead):
        ms = [r['m'][0] if lead < 12 else 0.5 * (r['m'][0] + r['m'][2]) if lead < 24 else r['m'][2] if lead < 48 else r['m'][3] for r in st]
        w = [1 / max(1, m) ** 2 for m in ms]; S = sum(w); return [x / S for x in w]
    use2 = bool(MOJA2['fit'].get('*'))
    def blend2(k, j):
        pid = ids[j]; z = ZONE.get(pid, 'obala'); z = 'obala' if z == 'planina' else z
        fz, fa = MOJA2['fit'].get(z, {}), MOJA2['fit'].get('*', {})
        su = sv = ss = ws = 0.0
        for mid, rows in M.items():
            if mid == 'moja' or mid in EXCLUDE_MODELS: continue
            f = rows[k][j] if k < len(rows) else None; st_ = fz.get(mid) or fa.get(mid)
            if not f or not st_: continue
            a_, b_, err = st_[0], st_[1], st_[2]
            x = math.hypot(*f); y = max(0.0, a_ + b_ * x)
            w = 1 / max(1.0, err) ** MOJA2['pw']; wd = 1 / max(15, MOJA2['dir'].get(mid, 35)) ** 2
            if x > 0.3: su += wd * f[0] / x; sv += wd * f[1] / x
            ss += w * y; ws += w
        if not ws: return None
        mag = math.hypot(su, sv); sp = ss / ws
        return (su / mag * sp, sv / mag * sp) if mag > 1e-6 else (0.0, 0.0)
    def blend(k, j, lead):
        if use2: return blend2(k, j)
        w = weights(lead); rot = 1 if lead <= 0 else max(0.5, 1 - lead / 48)
        su = sv = ss = W = 0
        for r, wr in zip(st, w):
            f = r['rows'][k][j] if k < len(r['rows']) else None
            if not f: continue
            a = -math.radians(r['bias'] * rot); cu = f[0] * math.cos(a) + f[1] * math.sin(a); cv = -f[0] * math.sin(a) + f[1] * math.cos(a)
            su += wr * cu; sv += wr * cv; ss += wr * math.hypot(*f) * r['ratio']; W += wr
        if not W: return None
        mu, mv, sp = su / W, sv / W, ss / W; mag = math.hypot(mu, mv)
        return (mu / mag * sp, mv / mag * sp) if mag > 0.01 else (0.0, 0.0)
    res = []
    for j, pid in enumerate(ids):
        m = meas.get(pid)
        if not m: continue
        b = blend(k_now, j, 0)
        if b: res.append((m[4], m[5], m[0] - b[0], m[1] - b[1]))
    ll = {p['id']: (p['lat'], p['lon']) for p in places}
    rows = []
    for k in range(nK):
        t = t0 + k * H; lead = (t - now) / H
        if t <= now: rows.append([None] * len(ids)); continue
        fade = math.exp(-lead / 4); row = []
        for j, pid in enumerate(ids):
            b = blend(k, j, lead)
            if not b: row.append(None); continue
            du = dv = 0
            if fade > 0.02 and pid in ll:
                la, lo = ll[pid]; sw = su = sv = 0
                for (rla, rlo, ru, rv) in res:
                    dk = math.hypot((rla - la) * 111, (rlo - lo) * 111 * math.cos(math.radians(la)))
                    if dk > 60: continue
                    w = 1 / (dk * dk + 25); sw += w; su += w * ru; sv += w * rv
                if sw: wl = min(1, sw * 400) * fade; du, dv = su / sw * wl, sv / sw * wl
            row.append([round(b[0] + du, 1), round(b[1] + dv, 1)])
        rows.append(row)
    return {'created': int(now * 1000), 't0': P0['t0'], 'step': P0.get('step', H * 1000), 'places': ids, 'uv': True, 'models': {'moja': rows},
            'v': '2.1' if use2 else '1',
            'weights': {r['id']: round(w, 3) for r, w in zip(st, weights(0))},
            'recipe': {r['id']: {'w0': round(w, 3), 'w24': round(w24, 3), 'w48': round(w48, 3), 'ratio': round(r['ratio'], 2), 'turn': round(r['bias'])}
                       for r, w, w24, w48 in zip(st, weights(0), weights(30), weights(60))}}
mlog = load('moja_log.json', [])   # (weights, speed ratio, direction turn) of every MOJA issue, 90 days
mj = [k for k, v in fc.items() if 'moja' in v.get('models', {})]
if not mj or now - max(int(k) for k in mj) / 1000 >= 3 * H - 600:
    try:
        m_ = moja_issue()
        if m_:
            fc[str(m_['created'])] = m_; print('MOJA na serveru izrađena, težine sada:', m_['weights'])
            mlog.append({'t': int(now), 'models': m_['recipe']})   # every issue's recipe, for the analysis
        else: print('MOJA: premalo mjerenja ili nema prognoze modela')
    except Exception as e: print('!! MOJA', e)

for k in [k for k in verif if k < (dt.datetime.fromtimestamp(now, ZG) - dt.timedelta(days=90)).strftime('%Y-%m-%d')]: del verif[k]
json.dump(verif, open(os.path.join(OUT, 'verif.json'), 'w'), separators=(',', ':'))

mlog = [x for x in mlog if x['t'] >= now - 90 * 24 * H]
json.dump(mlog, open(os.path.join(OUT, 'moja_log.json'), 'w'), separators=(',', ':'))

# ---------------- 90-day memory: the measured wind and pressure at every place, hourly (for scoring by situation later) ----------------
arch = load('archive.json', {})
hr = str(int(now // H * H))
arch[hr] = {p['id']: [round(p['wspd'], 1), p.get('wdir'), p.get('pres')] for p in live_places if p.get('wspd') is not None and not p.get('vol') and now - p.get('t', 0) < 2 * H}
for k in [k for k in arch if int(k) < now - 90 * 24 * H]: del arch[k]
json.dump(arch, open(os.path.join(OUT, 'archive.json'), 'w'), separators=(',', ':'))
print('arhiva mjerenja:', len(arch), 'sati')

# ---------------- measured pressure gradients (with the places, so the app can read the same from each model) ----------------
def group(names):
    pts = []
    for n in names:
        if n in P and P[n].get('pres'): pts.append((P[n]['lat'], P[n]['lon'], P[n]['pres']))
        elif n in hist['stations']:
            t_, v_ = last(hist['stations'][n], 3 * H)
            if v_ and v_.get('pres') and v_.get('lat'): pts.append((v_['lat'], v_['lon'], v_['pres']))
    return pts
GRADS = []
for gid, name, hi, lo in (('bura_kv', 'Bura – Kvarner (unutrašnjost − obala)', ['Ogulin', 'Plaški', 'Bosiljevo', 'Gospić'], ['Senj', 'Rijeka', 'Crikvenica', 'Rab']),
                          ('bura_da', 'Bura – Dalmacija (unutrašnjost − obala)', ['Gospić', 'Knin'], ['Zadar', 'Šibenik', 'Split-Marjan']),
                          ('jugo', 'Jugo (jug − sjever Jadrana)', ['Molunat', 'Dubrovnik', 'Lastovo', 'Palagruža'], ['Kvarner', 'Rijeka', 'Senj', 'Pula-aerodrom'])):
    A, B_ = group(hi), group(lo)
    if len(A) >= 1 and len(B_) >= 2:
        GRADS.append({'id': gid, 'name': name, 'obs': round(sum(x[2] for x in A) / len(A) - sum(x[2] for x in B_) / len(B_), 1),
                      'a': [[round(x[0], 3), round(x[1], 3)] for x in A], 'b': [[round(x[0], 3), round(x[1], 3)] for x in B_]})
print('Gradijenti:', ', '.join(f"{g['id']} {g['obs']:+.1f} hPa" for g in GRADS))

# 72 h series for the app (buoys every 30 min, stations hourly)
series = {}
KEEP = ('wspd', 'wgust', 'wdir', 'pres', 'tair', 'rh', 'hs', 'hmax', 'tp', 'vdir', 'sst')
for pid, name, kind, lat, lon, feeds in REGISTRY:
    out = {}
    for src, key in sorted(feeds, key=lambda f: {'buoy': 0, 'amp': 1, 'izor': 2, 'xml': 3, 'arso': 4, 'metar': 5, 'mm': 1.5, 'cro': 6}[f[0]]):
        have = sorted(int(x) for x in out)
        for t_, v in sorted(feed_series(src, key).items()):
            ti = int(t_)
            if ti < now - 72 * H: continue
            if src in ('buoy', 'amp') and ti % 1800 and ti < now - 4 * H: continue   # every 30 min is enough for the graphs; the last 4 h in full ("Prije starta" follows how the wind fills in)
            if t_ not in out and src not in ('buoy', 'amp') and any(abs(ti - h) < (8 if ti > now - 4 * H else 25) * 60 for h in have): continue   # already covered
            # (at the same full hour the hourly XML still fills in what the graph lacks: sea-level pressure)
            r = {k: v[k] for k in KEEP if v.get(k) is not None}
            if src in ('cro', 'mm'): r = {k: r[k] for k in ('wspd', 'wgust', 'wdir', 'tair') if k in r}
            if r: out.setdefault(t_, {}).update({k: x for k, x in r.items() if k not in out.get(t_, {})})
    if out: series[pid] = dict(sorted(out.items(), key=lambda kv: int(kv[0])))

json.dump(hist, open(os.path.join(OUT, 'history.json'), 'w'), separators=(',', ':'))
json.dump({'created': int(now), 'places': places, 'signals': signals, 'series': series, 'errors': errors, 'skill': SKILL, 'grads': GRADS, 'moja2': MOJA2,
           'note': 'DHMZ izvorni nekontrolirani podaci (plutače i automatske postaje očitane s grafova, plutače vjetar na 3 m); METAR (aerodromi); ARSO (Koper, Portorož); IZOR; nova mreža DHMZ-a putem Crometeo.hr; volonterske postaje: Crometeo.hr (neslužbeno, uz pristanak, samo nekomercijalno).'},
          open(os.path.join(OUT, 'obs.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
# past.json: the models' wind at the places for the last 12 h, each hour from the newest package made before it. The cloud package starts
# only ~2 h back; the tab "Odluka" needs 6 h to see which models the stations support (read only by that tab)
try:
    h1, past = 3600000, {}
    made = sorted(fc.values(), key=lambda x: -x['created'])
    for t in range(int(now * 1000) // h1 * h1 - 12 * h1, int(now * 1000) + h1, h1):
        for mid in {m for x in made for m in x['models'] if m != 'moja' and m not in EXCLUDE_MODELS}:
            for x in made:
                k = (t - x['t0']) // x['step']
                if x['created'] > max(t, 0) or (t - x['t0']) % x['step'] or not x.get('uv') or k < 0 or mid not in x['models'] or k >= len(x['models'][mid]): continue
                past.setdefault(mid, {})[str(t)] = {pid: f for pid, f in zip(x['places'], x['models'][mid][k]) if f}; break
    json.dump({'created': int(now), 'models': past}, open(os.path.join(OUT, 'past.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
    print('prošli sati modela:', {m: len(v) for m, v in past.items()})
except Exception as e: print('!! past.json', e)
print(f'Mjesta: {len(places)} ({len(live_places)} javlja se), signali: {len(signals)}', '|', ' · '.join(s['title'] for s in signals))
for p in live_places[:60]: print('  ', p['name'], p.get('by'), {k: p.get(k) for k in ('wspd', 'wgust', 'wdir', 'pres', 'dp3', 'hs', 'tair', 'rh')})
