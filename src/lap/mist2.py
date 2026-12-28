"""Mistake costs for the locked plan, brake and lift errors separated (independent simulator)."""
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
import numpy as np, json, pickle, verify as V
W='/tmp/claude-0/s/193920598711/scratchpad/work/'; r=pickle.load(open(W+'final.pkl','rb')); p=r['p']; P=r['path']; X=r['X']; seg=np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T); S=np.r_[0,np.cumsum(seg)]; L=S[-1]; S=S[:-1]
Q=np.vstack([P[-3:],P,P[:3]]); th=np.unwrap(np.arctan2(*(np.gradient(Q,axis=0)[:,::-1]).T))[3:-3]; XY=P-P.mean(0); par=V.par.copy(); par[0]=p['m']; par[5]=p['mu']
EV=np.array(json.load(open(W+'style_dab20.json'))['ev'],float); N=['T1','T2','T5-6','T7','T8','T10','T16-17']
def go(e): o,l=V.run(XY,S,L,th,r['head'],X[:,5],X[:,4],X[:,2],X[:,3],e,par,2,0.,0,.03); return (round(float(o[-1]),2),round(float(np.abs(l[:,2]).max()),2)) if len(l)>1000 and o[-1]>30 else ('spin',9)
b=go(EV)[0]; out={'base':b}; f=lambda a:(a[0] if a[0]=='spin' else round(a[0]-b,2),a[1])
for i,n in enumerate(N):
    d={}
    for k,dx in (('lift4early',-4),('lift2late',2)): e=EV.copy(); e[i,0]+=dx; d[k]=f(go(e))
    v=X[np.searchsorted(S,EV[i,1])%len(S),2]; e=EV.copy(); e[i,1]+=.3*v; d['throttle.3late']=f(go(e))
    e=EV.copy(); e[i,1]-=3; d['throttle3mEarly']=f(go(e))
    if EV[i,4]>0:
        for k,dx in (('brake4early',-4),('brake2early',-2),('brake2late',2),('brake4late',4)): e=EV.copy(); e[i,3]+=dx; e[i,6]+=dx; d[k]=f(go(e))
        e=EV.copy(); e[i,4]*=2; d['twice as hard']=f(go(e)); e=EV.copy(); e[i,4]=0; d['no brake']=f(go(e))
    out[n]=d; print(n,d,flush=True)
json.dump(out,open(W+'mist2.json','w'))
