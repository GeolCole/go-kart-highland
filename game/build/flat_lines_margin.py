"""Best lines when a driver refuses to lift in one corner (src/lap/v2flat.py), saved so the game's physics can drive them."""
import sys,os; os.chdir('/work'); sys.path.insert(0,'/work/py'); from ocp import *; import json
from mate6 import st,LB0,BW
EXN={'T1':(40,92),'T2':(98,150),'T7':(262,318)}
OUT='/work/game/test/flat_margin.json'; res={}
ref=base_ref(2.0); w=(4e-3,1e-2,1.2e-2); p={**P0,'mu':1.42,'m':219.,'hpw':6.4,'vtop':48.3/3.6,'uf':.965,'ur':.95,'urb':.90,'lam':0.05,'l1':0,'bmax':.2,'bwin':BW}
def pack(r):
    from plandata import O; P_=r['path']-O; X=r['X']; f=lambda a,k: np.round(np.asarray(a)*k).astype(int).tolist()
    return dict(lap=r['lap'],P=f(P_.ravel(),1000),h=f(np.unwrap(r['head']),1e5),v=f(X[:,2],1e4),vy=f(X[:,3],1e4),r=f(X[:,4],1e4),steer=f(X[:,5],1e5),thr=f(np.clip(X[:,6],0,1),1e4),brk=f(np.clip(X[:,7],0,1),1e4))
base=solve(ref,p,w=w); res['opt']=pack(base); print('opt',base['lap'],flush=True)
for c in EXN:
    r=base; a,b=st(EXN[c][0]),st(EXN[c][1]); ok=True
    for tm in (.2,.4,.6,.75,.85,.92,.96,.985,.999):
        q=dict(p,lwin=[(-1,a),(b,LB0+5)],tmin_flat=tm,mu_init=3e-3); g=solve(ref,q,w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=160)
        if not g['ok']:
            g=solve(ref,dict(q,mu_init=3e-2),w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=160)
            if not g['ok']: ok=False; break
        r=g
    if ok: res[c]=pack(r)
    print(c,ok,'cost',round(r['lap']-base['lap'],3),flush=True); json.dump(res,open(OUT,'w'))
