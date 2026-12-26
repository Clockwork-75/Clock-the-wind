# Clock the RSH – rsh/data/fleet.json: the boats of the race (official start-line allocation + division list with IRC) and
# their polars from public ORC certificates (github.com/jieter/orc-data, MIT). Usage: build_fleet.py <si.txt> <orc-data dir> <out>
# A boat without her own certificate gets the median certificate of her class ("klasa") or a scaled sister ("procjena").
import sys, re, json, glob, os
SI, ORC, OUT = sys.argv[1:4]
L = open(SI).read().split('\n')
i0 = next(i for i, l in enumerate(L) if 'startlines' in l); i1 = next(i for i, l in enumerate(L) if 'division-list' in l)
head = re.compile(r'^([A-Z]{0,4}\d+[A-Z]?|[A-Z]\d+|A5|K1)\s+(.+)$')
alloc = [m.groups() for l in L[i0 + 1:i1] if (m := head.match(l)) and not l.startswith(('LINE', 'ROLEX'))]
div = {}
for l in L[i1 + 1:]:
    m = re.match(r'^(\S+)\s+(.+?)\s+([012]\.\d{3})$', l)
    if m and m.group(1) not in div: div[m.group(1)] = float(m.group(3))
C = {}
for f in glob.glob(ORC + '/site/data/*/*.json'):
    try: j = json.load(open(f))
    except Exception: continue
    C[j['sailnumber']] = j
def med(rx, lo=0, hi=9999):
    c = [j for j in C.values() if j['boat']['type'] and re.search(rx, j['boat']['type'], re.I) and lo <= j['rating']['gph'] <= hi]
    c.sort(key=lambda j: j['rating']['gph']); return c[len(c) // 2] if c else None
def cert(k): return C.get(k)
# sail → (name, design as shown, polar source, kind, factor, draft)   kind: 'o' own certificate, 'k' class, 'p' estimate
X = {
 '52566': ('Alive', 'Reichel/Pugh 66', cert('AUS/AUS52566') or cert('AUS/52566'), 'o', 1, 4.6),
 'AUT1': ('Cockatoo', 'Volvo Open 70', cert('AUS/ITA70'), 'k', 1, 4.5), 'ITA70': ('Ichi Ban', 'Volvo Open 70', cert('AUS/ITA70'), 'o', 1, 4.5),
 'SYD1000': ('InfoTrack', 'Juan K 100 (ex LawConnect)', cert('AUS/HKG2276'), 'p', 1.0, 5.5),
 'CAY007': ('Tribeca Loyal', 'VPLP/Verdier 100 (ex Comanche)', cert('AUS/HKG2276'), 'p', 1.05, 6.8),
 'AUS10': ('Moneypenny', 'Reichel/Pugh 69', cert('AUS/AUS10'), 'o', 1, 4.6), 'AUS98888': ('No Limit', 'Reichel/Pugh 63', cert('AUS/98888'), 'o', 1, 4.4),
 'AUS72': ('URM Group', 'Reichel/Pugh Maxi 72', cert('AUS/AUS72'), 'o', 1, 5.3), 'AUS1001': ('Wild Thing 100', 'Super Maxi', cert('AUS/525100'), 'p', 0.98, 5.4),
 'AUS100': ('Palm Beach XI', 'Reichel/Pugh 100 (ex Wild Oats XI)', cert('AUS/AUS10001'), 'o', 1, 5.9),
}
R = {  # class certificates: regex on the ORC type (+ GPH window)
 '1701': r'gp ?42', 'GBR2888L': r'santa cruz 7[02]', 'AUS1': r'gp ?42', '52650': r'j ?/? ?65|j ?133', '60666': r'marten 67', 'R33': r'ker 40\+', 'USA54': r'class ?40', '4240': r'swan 42 c|club ?swan 42|swan 42$',
 '5200': r'tp ?-?52', '025': r'botin 52', 'AUS8899': r'cookson 50|tp ?-?52', '9277': r'ker 40$', 'SYD5': r'frers 61', '6363': r'first 50', '2527': r'x-?55', 'AUS545': r'farr 45', '7204': r'class ?40', '6952': r'tp ?-?52', 'A164': r'cookson 50',
 '44': r'kernan 44|ker 43|gp ?42', 'NZL55555': r'tp ?-?52', 'NZL76': r'class ?40', '6559': r'sydney 47|dk ?46', 'AUS11888': r'cookson 50',
 '9407': r'dehler 41|dehler 42', 'A140': r'first 40$', '1545': r'sun ?fast 3600', '7777': r'cookson 12', '8251': r'sydney ?38', '3838': r'sydney ?38', 'AUS026': r'dehler 30', '6755': r'47[.]7', 'M762': r'farr 40 ior|farr 40 ajax|one tonner', '7709': r'cookson 12',
 'R1111': r'mumm ?36|farr 36', '7126': r'dehler 46', '36111': r'mumm ?36', 'ST36': r'sydney ?36', 'AUS888': r'jpk 10[.,]?[58]0', '1': r'jpk 10[.,]?[13]0|sun ?fast 3300', '0404': r'first 40$', '5656': r'sydney ?38', '110': r'farr 11|young 11|farr 36',
 'R6155': r'sydney ?38', 'RQ130': r'j ?/? ?130', 'ASC1': r'first 40 ?cr', '6837': r'dk ?4[36]', 'SB5005': r'hanse 505', 'YC110S': r'47[.]7', '6499': r'sydney ?36', '0122': r'j ?/? ?122', '99999': r'farr 280|farr 30|mumm 30', '198': r'italia 12|italia 11', 'R935': r'summit 35', '07': r'dehler 46', 'R3600': r'sun ?fast 3600',
 '5612': r'47[.]7', 'FRA777': r'sun ?fast 3300', 'AUS110': r'j ?/? ?99', 'AUS3300': r'sun ?fast 3300', 'AUS53': r'first 53', 'M434': r'elan impression 4|bavaria 4[2-6]', 'SM847': r'oceanis 473|oceanis 4[67]', 'AUS99': r'j ?/? ?99', '7551': r'oceanis 5[05]|jeanneau 5[34]', 'SM1808': r'j ?/? ?99', 'MK8': r'swan 40', 'A5': r'welbourn 50',
 'SA982': r'northshore|sydney 38|first 38', 'MYC99': r'j ?/? ?99', 'FRA85': r'pogo ?40', '294': r's ?& ?s 47|swan 48|swan 47', 'K1': r'x-?382|dehler 39', '7878': r'lyons 5|oceanis 5[05]', 'N40': r'sydney ?40|first 40[.]7', '214': r'davidson 52|farr 50|swan 53', '4023': r'farr 11[.]6|farr 1104|farr 38', '370': r'x-?382|dehler 39|first 40[.]7', '50095': r'swan 46', '4411': r'j ?/? ?99', 'R298': r's ?& ?s 34|swan 36|contessa 3', '4343': r'farr 4[03]|one tonner|first 40[.]7' }
GPH = {}   # optional windows
EST = {'AUS8899', '44', 'R1111', '1', '110', '99999', '198', '5612', 'M434', '7551', 'SA982', '294', 'K1', '7878', '214', '370', 'R298', '4343', 'M762', '7204', 'AUS11888', 'RQ130', '6559', 'N40', '4023', 'R33', 'ASC1'}
NM = {'GBR2888L': 'Antipodes', 'AUS1': 'Back 2 Black', '4240': 'Free Bowl of Soup', '5200': 'Gusto', '025': 'Islero', 'AUS8899': 'KD5', 'SYD5': 'MRV', 'AUS545': 'Pretty Woman', '2527': 'PRCM Employment Hero Xanthus', 'NZL55555': 'V5', '6755': 'GWM Pennant Hills', 'R6155': 'PhillipCapital Faster Forward', '5656': 'OrderXpress Mondo', '6837': "She's the Culprit", '7126': 'Llama II', 'FRA777': 'BCI Origami', 'AUS53': 'Cadence & Co Odin', '294': 'Love & War', 'AUS888': 'Min River', '7878': 'Making Waves – Kayle', 'FRA85': 'Le Tiroflan', 'A5': 'Hutchies Yeah Baby', 'M434': 'Carpe Diem X', '6559': 'Wots Next'}
DES = re.compile(r'\b(Reichel ?/? ?Pugh|R/P|Volvo|Juan K|Vplp|Super Maxi|Botin|Santa Cruz|J/?\d|J130|J99|Marten|Class ?40|Club Swan|Tp52|Farr|Ker 40|Frers|Beneteau|X-55|Lutra|Cookson|Kernan|Alan Andrews|Sydney \d|Dehler|Sun ?Fast|Sunfast|Hick 10|Mumm|Jpk|Lombard|Young|Dk43|Hanse|Italia|Summit|Jeanneau|Trip|Elan|Radford|Swan 40|Welbourn|Northshore|Pogo|S&S|Knoop|Lyons|Davidson|Inglis|Nautor)', re.I)
def polar(j, k):
    v = j['vpp']; r = lambda x: round(x * k, 2)
    a = v['angles']; o = {'tws': v['speeds'], 'beatAngle': v['beat_angle'], 'beatVMG': [r(x) for x in v['beat_vmg']], 'gybeAngle': v['run_angle'], 'runVMG': [r(x) for x in v['run_vmg']], 'table': [{'twa': x, 'bsp': [r(y) for y in v[str(x)]]} for x in a]}
    return o
ENT = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'entries.json')))   # sail → id in the official tracker
boats, pol = [], {}
norm = lambda s: re.sub(r'[^A-Z0-9]', '', s.upper())
own = {}
for k, j in C.items():
    if k.startswith('AUS/'): own.setdefault(re.sub(r'^AUS', '', norm(k[4:])), []).append(j)
start = [10, 34, 66, 99]
for n, (sail, rest) in enumerate(alloc):
    line = next(i + 1 for i, e in enumerate(start) if n < e)
    m = DES.search(rest); design = rest[m.start():] if m else ''; nm_owner = rest[:m.start()].strip() if m else rest
    if sail in X: name, design, j, kind, k, draft = X[sail]
    else:
        c = [j for j in own.get(re.sub(r'^AUS', '', sail), []) if norm(j['name'])[:5] in norm(nm_owner) and len(norm(j['name'])) > 1]
        c = c or [j for j in own.get(re.sub(r'^AUS', '', sail), []) if sail in ('5200', '6952', '0122', '52650')]   # the same hull under her earlier name
        if c: j, kind = c[0], 'o'
        else: j, kind = med(R[sail], *GPH.get(sail, (0, 9999))), 'p' if sail in EST else 'k'
        name, k = NM.get(sail), 1; draft = j['boat']['sizes']['draft'] if j else 2.5
        if j is None: print('!! nema polara', sail, rest); continue
        if name is None:   # the name: capital words before the owner's mixed-case name
            w = []
            for x in nm_owner.split():
                if x != x.upper() or (len(w) and x in ('&',)): break
                w.append(x)
            name = ' '.join(x if re.match(r'^(J\d|\d+|II|III|IV|XI|X)$', x) else x.capitalize() for x in w)
    up = [x for x in nm_owner.split()]
    own_txt = ' '.join(x for i, x in enumerate(up) if any(c.islower() for c in x) or (i and any(c.islower() for c in up[i - 1]) and any(c.islower() for c in ' '.join(up[i:]))))
    pid = j['sailnumber'] + ('' if k == 1 else f'*{k}')
    pol.setdefault(pid, polar(j, k))
    e = ENT.get(sail, [None, False]); boats.append({'entry': e[0], 'dh': e[1], 'id': 'b' + re.sub(r'\W', '', sail), 'sail': sail, 'name': name, 'owner': own_txt.strip(' /&'), 'design': design, 'line': line, 'irc': div.get(sail), 'draft': round(min(7, max(1.6, draft or 2.5)), 1), 'polar': pid, 'pk': kind,
                  'cert': f"{j['boat']['type']} · {j['name'].title()} ({j['sailnumber'].split('/')[-1]})", 'gph': round(j['rating']['gph'] / k, 1), 'loa': j['boat']['sizes']['loa']})
from tune_100 import tune
from tune_krma import tune as krma
json.dump(krma(tune({'race': 199, 'source': 'CYCA – start-line allocation i division list (24.12.2026); polari: ORC certifikati (jieter/orc-data)', 'boats': boats, 'polars': pol})), open(OUT, 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(alloc), len(boats), 'polara', len(pol), os.path.getsize(OUT) >> 10, 'kB')
for b in boats: print(b['line'], b['sail'].ljust(9), b['name'][:28].ljust(28), b['owner'][:26].ljust(26), b['design'][:26].ljust(26), b['irc'], b['pk'], b['gph'], b['draft'], b['cert'][:44])
