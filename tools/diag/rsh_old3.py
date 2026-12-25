# fixtures of the official tracker (race 2025) for local tests: gzip+base64 in the log
import json,urllib.request,gzip,base64
from concurrent.futures import ThreadPoolExecutor
B='https://feeds.cycaracing.com/v2/races/'
def g(p):
    for k in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(B+p,headers={'User-Agent':'ClockTheRSH/1.0 (non-commercial)'}),timeout=25).read().decode()
        except Exception as e: err=repr(e)
    return 'ERR '+err
P=['185/at/202512270600/status','185/at/202512270000/status','185/at/202512281300/status','185/at/202512281900/status','185/at/202601011300/status','185/categories/1051/results/at/202512281900','185/categories/1052/results/at/202512281900','185/categories/1051/results/at/202512270600','185/categories/1052/results/at/202512270600','199/at/live/status','199/categories/1154/results/at/live','199/categories/1155/results/at/live']
with ThreadPoolExecutor(6) as ex: R=dict(zip(P,ex.map(g,P)))
s=json.loads(R[P[2]]); top=[e['raceEntryId'] for e in sorted(s,key=lambda e:min([c['catPlace'] or 999 for c in e['categories'] if c['name']=='Line Honours'] or [999]))][:6]
Q=[f'185/entries/{e}/track/at/202512281900' for e in top]+[f'185/entries/{top[0]}/track/at/202601011300']
with ThreadPoolExecutor(6) as ex: R.update(zip(Q,ex.map(g,Q)))
for k,v in R.items(): print(k,len(v),v[:140].replace('\n',' '))
b=base64.b64encode(gzip.compress(json.dumps(R).encode(),9)).decode(); print('LEN',len(b)); [print('B64 '+b[i:i+4000]) for i in range(0,len(b),4000)]
