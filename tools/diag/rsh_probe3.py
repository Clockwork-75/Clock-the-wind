"""ORC public database: active certificates of AUS boats (+ others), looking for the Sydney–Hobart fleet."""
import urllib.request, json, re
UA = {'User-Agent': 'ClockTheRSH-probe/1.0 (non-commercial sailing app)'}
def g(u, t=60):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t) as r: return r.status, r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()[:200]
    except Exception as e: return None, repr(e)[:200].encode()
W = r'comanche|loyal|infotrack|lawconnect|palm beach|wild oats|wild thing|ichi ban|alive|celestial|moneypenny|smuggler|islero|caro|gusto|^v5|min river|no limit|teasing|back 2 black|matador|love|whisper|willow|chutzpah|quest|zen|antipodes|naval|mistral|disko|midnight|sunfast|jpk'
C = r'jpk ?1[01]|tp ?52|volvo|vo ?70|sun ?fast 3[36]|100'
for u in ('https://data.orc.org/public/WPub.dll?action=DownBoatRMS&CountryId=AUS&ext=json', 'https://data.orc.org/public/WPub.dll?action=DownBoatRMS&CountryId=NZL&ext=json', 'https://data.orc.org/public/WPub.dll?action=DownBoatRMS&CountryId=FRA&ext=json'):
    st, b = g(u); print('==', u[-24:], st, len(b), b[:120] if st != 200 else '')
    if st != 200: continue
    try: rms = json.loads(b.decode('utf-8-sig')).get('rms', [])
    except Exception as e: print(e, b[:300]); continue
    print(len(rms), list(rms[0].keys())[:80] if rms else '')
    if 'AUS' in u and rms: print(json.dumps(rms[0].get('Allowances'))[:900])
    for r in rms:
        s = f"{r.get('YachtName')} | {r.get('Class')} | {r.get('SailNo')} | LOA {r.get('LOA')} | {r.get('Age_Year')} | {r.get('Family')} {r.get('C_Type')} {str(r.get('IssueDate'))[:10]}"
        if ('AUS' in u and (re.search(W, str(r.get('YachtName')).lower()) or float(r.get('LOA') or 0) > 13)) or re.search(C, str(r.get('Class')).lower()): print('  ', s)
