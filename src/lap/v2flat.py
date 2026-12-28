"""Cost of refusing to lift in one corner, with the engine measured from the video."""
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py'); from ocp import *; import json
from mate6 import st,LB0,BW
EXN={'T1':(40,92),'T2':(98,150),'T7':(262,318),'T9-10':(389,430),'T16-17':(536,586)}
mu,c=float(sys.argv[1]),sys.argv[2]; ref=base_ref(2.0); w=(4e-3,1e-2,1.2e-2); p={**P0,'mu':mu,'m':219.,'hpw':6.4,'vtop':48.3/3.6,'uf':1.0,'ur':.95,'urb':.90,'lam':0.05,'l1':0,'bmax':.2,'bwin':BW}
r=solve(ref,p,w=w); l0=r['lap']; a,b=st(EXN[c][0]),st(EXN[c][1]); ok=True; best=0
for tm in (.2,.4,.6,.75,.85,.92,.96,.985,.999):
    q=dict(p,lwin=[(-1,a),(b,LB0+5)],tmin_flat=tm,mu_init=3e-3); g=solve(ref,q,w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=160)
    if not g['ok']:
        g=solve(ref,dict(q,mu_init=3e-2),w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=160)
        if not g['ok']: ok=False; break
    r=g; best=tm
json.dump(dict(mu=mu,corner=c,opt=l0,reached=best,flat=ok,lap=r['lap'],cost=r['lap']-l0),open(f'work/m8_{mu}_{c}.json','w')); print(mu,c,'opt',round(l0,3),'flat reached',best,'cost',round(r['lap']-l0,3))
