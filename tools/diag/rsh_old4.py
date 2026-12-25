# where the time goes when one ECMWF hour is read
import subprocess,sys,os
if 'V' not in os.environ:
    subprocess.run('python3 -m venv /tmp/v4 && /tmp/v4/bin/pip -q install omfiles numpy urllib3 scipy',shell=True); os.environ['V']='1'; os.execv('/tmp/v4/bin/python',['/tmp/v4/bin/python','-u',os.path.abspath(__file__)])
import time,numpy as np
src=open('../rsh/om_models.py').read() if os.path.exists('../rsh/om_models.py') else open('tools/rsh/om_models.py').read()
sys.argv=['x','ecmwf','0','0','-45','-32.5','145.5','154.5','x']; exec(src[:src.index('grid = None; msgs')])
class T(Http):
    def _get(self,p,r): t=time.time(); q=super()._get(p,r); self.log.append((r,len(q.data),round(time.time()-t,3))); return q
for m,sl in (('ecmwf_ifs',(0,slice(5236820,5776676))),('ncep_gfs025',(slice(180,232),slice(1300,1340)))):
    fs=T(); fs.log=[]; j=latest(m); u=url(m,j['reference_time'],j['valid_times'][30]); t=time.time(); r=R.from_fsspec(fs,u); print(m,'otvaranje',round(time.time()-t,2),fs.log,'varijabli',r.num_children)
    for k in ('wind_u_component_10m','wind_gusts_10m','wind_gusts_10m'):
        fs.log.clear(); t=time.time(); c=child(r,m,k); a=time.time()-t; n=len(fs.log); x=fs.log[:3]; c0=(c.shape,c.chunks); t=time.time(); d=np.asarray(c[sl]); print(k,'traženje',round(a,2),n,x,'oblik',c0,'čitanje',round(time.time()-t,2),len(fs.log)-n,sum(q[1] for q in fs.log[n:])//1000,'kB',fs.log[n:n+6])
