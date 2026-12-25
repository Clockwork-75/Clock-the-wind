# joint fit: log(speed) of every pair of boats sailing near each other at the same time; the shared wind error cancels.
# each boat gets a smooth surface over wind angle × wind speed, against Loyal/Comanche; ridge towards 0 differences between nodes
import json,sys,math,numpy as np,collections
M=sys.argv[1]; rows=json.load(open(f'{sys.argv[2]}/rows_{M}.json')); MAXD=float(sys.argv[3]) if len(sys.argv)>3 else 30
A=[45,75,105,140]; W=[6,11,15,20,27]; B=['INF','WOX','SHK','WT','PBX','BJ']; na,nw=len(A),len(W); N=na*nw
ref=json.load(open(f'{sys.argv[2]}/ref.json'))
def wt(xs,x):
    if x<=xs[0]: return [(0,1.)]
    if x>=xs[-1]: return [(len(xs)-1,1.)]
    i=max(j for j in range(len(xs)-1) if xs[j]<=x); f=(x-xs[i])/(xs[i+1]-xs[i]); return [(i,1-f),(i+1,f)]
def feat(o): return [(i*nw+j,a*b) for i,a in wt(A,o['twa']) for j,b in wt(W,o['tws'])]
G=collections.defaultdict(list)
for o in rows: G[(o['r'],o['k'])].append(o)
P=[]; 
for (r,k),L in G.items():
    for i in range(len(L)):
        for j in range(i+1,len(L)):
            a,b=L[i],L[j]
            if a['h']==b['h'] or a['h'] not in ['LOY']+B or b['h'] not in ['LOY']+B: continue
            d=math.hypot((a['la']-b['la'])*60,(a['lo']-b['lo'])*60*.79)
            if d>MAXD or abs(a['tws']-b['tws'])>5: continue
            up=lambda o:o['twa']<65; dn=lambda o:o['twa']>132
            if (up(a) and up(b)) or (dn(a) and dn(b)):
                if abs(a['twa']-b['twa'])>28: continue
                va,vb=[o['sog']*abs(math.cos(math.radians(o['twa'])))/o['refv'] for o in (a,b)]
                m=(a['twa']+b['twa'])/2; a={**a,'twa':m}; b={**b,'twa':m}
            else:
                if abs(a['twa']-b['twa'])>14: continue
                va,vb=a['sog']/a['ref'],b['sog']/b['ref']
            if min(va,vb)<.2: continue
            P.append((r,f'{r}:{k//12}:{a["h"]}{b["h"]}',a,b,math.log(va/vb),d))
nb=collections.Counter(p[1] for p in P)
def solve(P,lam=1.2,mu=.25):
    X=np.zeros((len(P),N*len(B))); y=np.array([p[4] for p in P]); w=np.array([1/(1+p[5]/12)/math.sqrt(nb[p[1]]) for p in P])
    for n,(r,bl,a,b,q,d) in enumerate(P):
        for o,s in ((a,1),(b,-1)):
            if o['h']!='LOY':
                z=B.index(o['h'])*N
                for i,f in feat(o): X[n,z+i]+=s*f
    R=[]
    for bi in range(len(B)):
        for i in range(na):
            for j in range(nw):
                c=np.zeros(N*len(B)); c[bi*N+i*nw+j]=mu; R.append(c)
                if i+1<na: c=np.zeros(N*len(B)); c[bi*N+i*nw+j]=lam; c[bi*N+(i+1)*nw+j]=-lam; R.append(c)
                if j+1<nw: c=np.zeros(N*len(B)); c[bi*N+i*nw+j]=lam; c[bi*N+i*nw+j+1]=-lam; R.append(c)
    R=np.array(R); RR=R.T@R; u=np.ones(len(P)); t=np.zeros(N*len(B))
    for _ in range(8):
        ww=w*w*u; t=np.linalg.solve((X*ww[:,None]).T@X+RR,X.T@(ww*y)); e=np.abs(y-X@t); u=1/np.maximum(1,e/.06)
    return t
t=solve(P); races=sorted({p[0] for p in P}); rng=np.random.default_rng(3); bs=[]
for _ in range(24):
    pick=rng.choice(races,len(races)); bs.append(solve([p for r in pick for p in P if p[0]==r]))
sd=np.std(bs,axis=0); print(M,'parova',len(P),'blokova',len(nb),'utrke',races); out={}
cnt=collections.defaultdict(set)
for r,bl,a,b,q,d in P:
    for o in (a,b):
        cnt[(o['h'],min(range(na),key=lambda i:abs(A[i]-o['twa'])),min(range(nw),key=lambda j:abs(W[j]-o['tws'])))].add(bl)
for bi,h in enumerate(B):
    S=np.exp(t[bi*N:(bi+1)*N].reshape(na,nw)); E=sd[bi*N:(bi+1)*N].reshape(na,nw); out[h]=S.tolist(); print(h,'prema Loyalu (%), ± i broj 2-satnih blokova;  vjetar',W)
    for i in range(na): print('  %3d°'%A[i],'  '.join('%+5.1f ±%.0f (%d)'%((S[i,j]-1)*100,E[i,j]*100,len(cnt[(h,i,j)])) for j in range(nw)))
json.dump(out,open(f'{sys.argv[2]}/fit_{M}.json','w'))
