import json
g=lambda n:json.load(open(f's_{n}/fit_ecmwf_ifs.json'))
import os
for n in ('sve','od2022','pros2026'):
    if not os.path.exists(f's_{n}/fit_ecmwf_ifs.json'): raise SystemExit('nema '+n)
S,R,D=g('sve'),g('od2022'),g('pros2026'); p=lambda x:(x-1)*100; m=lambda a,b:[[(p(x)+p(y))/2 for x,y in zip(r,q)] for r,q in zip(a,b)]
F=[1,1,.5,0,0]; r1=lambda M:[[round(x,1) for x in r] for r in M]
L=m(S['INF'],R['INF']); I=[[min(0,v+w*F[j]*(p(D['INF'][i][j])-v)) if j>2 and i==0 else v+w*F[j]*(p(D['INF'][i][j])-v) for j,v in enumerate(L[i])] for i,w in enumerate((.5,.25,.25,.25))]
W=m(R['WT'],D['WT']); P=m(S['WOX'],R['PBX']); Y=[[100*(1/x-1) for x in r] for r in S['SHK']]
for n,x in (('Loyal prema HKG2276',Y),('InfoTrack',I),('Palm Beach XI',P),('Wild Thing 100',W)): print(n,r1(x))
