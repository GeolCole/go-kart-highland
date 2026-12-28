"""The study's pedal events in the ORIGINAL python simulator, on final.pkl: reference numbers for node test (5)."""
import sys,json; sys.path.insert(0,'/work/py'); import numpy as np, verify as V, pickle
print('events file L',float(np.hypot(*np.diff(np.vstack([(q:=pickle.load(open('/work/work/v2_dab20_1.42_6.4_219.pkl','rb')))['path'],q['path'][:1]]),axis=0).T).sum()),'nodes',len(q['path']),'final L',V.L,len(V.P))
B=np.array([[56.6,62.4,0,0,0,0,0],[115.0,122.8,0,0,0,0,0],[210.3,222.2,0,217.8,.2,2.2,220.4],[280.2,292.5,0,0,0,0,0],[356.3,375.1,0,362.2,.2,1.8,364.5],[551.3,562.2,0,0,0,0,0]],float)
def go(e):
    o,l=V.run(V.XY,V.S,V.L,V.th,V.hd,V.Dref,V.Rref,V.Vref,V.vyr,e,V.par,2,0.,0,.03); return (float(o[-1]) if o[-1]>30 and len(l)>1000 else None, float(np.abs(l[:,2]).max()),float(l[np.abs(l[:,2]).argmax(),1]))
print('base',go(B)); out={'base':go(B)}
# the same events moved to the matching places of final.pkl
P2=q['path']; S2=np.r_[0,np.cumsum(np.hypot(*np.diff(np.vstack([P2,P2[:1]]),axis=0).T))][:-1]
def conv(s): i=int(np.argmin(abs(S2-s))); d=((V.P-P2[i])**2).sum(1); j=int(d.argmin()); return float(V.S[j]+(s-S2[i]))
B2=B.copy()
for r in B2:
    r[0]=conv(r[0]); r[1]=conv(r[1])
    if r[4]>0: d=conv(r[3])-r[3]; r[3]+=d; r[6]+=d
print('converted',B2.round(2).tolist()); print('base converted',go(B2)); out['B2']=B2.round(3).tolist(); out['base2']=go(B2); N=['T1','T2','T5-6','T7','T8','T16-17']; b=go(B2)[0]; out['m']={}
for i,n in enumerate(N):
    d={}
    for k,c,dx in (('early4',0,-4),('late2',0,2),('late4',0,4),('thr5',1,-5)): e=B2.copy(); e[i,c]+=dx; g=go(e); d[k]=[None if g[0] is None else round(g[0]-b,3),round(g[1],2)]
    out['m'][n]=d; print(n,d)
json.dump(out,open('/work/game/test/ref_events.json','w'))
