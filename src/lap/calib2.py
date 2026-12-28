"""Joint calibration. For a tyre variant: (1) grip that makes the best possible 80 kg lap = record*(1-gap); (2) lap of a 90 kg driver who is flat everywhere except three 20 % brakes at the same grip."""
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
from ocp import *; import pickle, json
from mate6 import LB0,BW
tag,C,apk,vt,hpw=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4])/3.6,float(sys.argv[5]); mus=[float(x) for x in sys.argv[6].split(',')]
ref=base_ref(2.0); w=(4e-3,1e-2,1.2e-2); LW=[(200,256),(352,418),(566,622)]
def par(mu,m,**k): return {**P0,'mu':mu,'m':m,'C':C,'apk':apk,'vtop':vt,'hpw':hpw,'uf':1.0,'ur':.95,'urb':.90,'lam':0.05,'l1':0,'bmax':.2,'bwin':BW,**k}
out={'tag':tag,'C':C,'apk':apk,'vtop':vt*3.6,'hp':hpw,'opt':{},'flat':{}}
r=solve(ref,par(mus[0],210.),w=w)
for mu in mus:
    g=solve(ref,par(mu,210.,mu_init=3e-3),w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=250)
    if g['ok']: r=g; out['opt'][mu]=round(g['lap'],3)
r=solve(ref,par(1.9,220.),w=w)
for tm in (.5,.8,.95,.999):
    g=solve(ref,par(1.9,220.,lwin=LW,tmin_flat=tm,mu_init=3e-3),w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=200)
    if not g['ok']: out['flat']['fail']=tm; break
    r=g
else:
    for mu in (1.75,1.62,1.53,1.46,1.42,1.39,1.36,1.33,1.30,1.28):
        g=solve(ref,par(mu,220.,lwin=LW,mu_init=3e-3),w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=200)
        if not g['ok']: g=solve(ref,par(mu,220.,lwin=LW,mu_init=5e-2),w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=250)
        if not g['ok']: break
        r=g; out['flat'][mu]=round(r['lap'],3)
json.dump(out,open(f'work/c2_{tag}.json','w')); print(json.dumps(out),flush=True)
