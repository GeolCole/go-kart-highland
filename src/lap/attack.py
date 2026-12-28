"""Plan variants: grip level x driver mass x braking style. style 'trail' = squeeze and bleed off (first plan); 'dab' = one short brake while the kart is still straight, then coast."""
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
from ocp import *; import pickle, json
from final1 import w,ln
from final4 import BWT
from mate6 import st
F=pickle.load(open('work/final.pkl','rb'))
DAB=[(st(205),st(220)),(st(346),st(362)),(st(546),st(560))]
def events(r):
    X,dt,P=r['X'],r['dt'],r['path']; FP=F['path']; fs=np.r_[0,np.cumsum(np.hypot(*np.diff(np.vstack([FP,FP[:1]]),axis=0).T))][:-1]
    near=np.array([fs[np.argmin(((FP-q)**2).sum(1))] for q in P]); N=len(near); ev=[]; off=(X[:,6]<.93)|(X[:,7]>.02); i=0; start=np.argmax(~off)
    idx=[(start+k)%N for k in range(N)]; k=0
    while k<N:
        if off[idx[k]]:
            j=k
            while j<N and off[idx[j]]: j+=1
            I=np.array(idx[k:j]); br=I[X[I,7]>.02]; d=float(dt[I].sum())
            if d>.12: ev.append(dict(lift=round(float(near[I[0]]),1),full=round(float(near[idx[j%N]]),1),dur=round(d,2),vin=round(float(X[I[0],2]*3.6),1),vmin=round(float(X[np.array([(q)%N for q in range(I[0],I[0]+len(I)+30)]),2].min()*3.6),1),bon=round(float(near[br[0]]),1) if len(br) else None,boff=round(float(near[br[-1]]),1) if len(br) else None,bdur=round(float(dt[br].sum()),2),bpk=round(float(X[br,7].max()),2) if len(br) else 0,imp=round(float((dt[br]*X[br,7]).sum()),3)))
            k=j
        k+=1
    return ev
if __name__=='__main__':
    style,mu,m,bmax,ds=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4]),float(sys.argv[5]); ref=resample_closed(F['path'],ds,smooth=0.0015*len(F['path'])*0.02)
    p={**F['p'],'mu':mu,'m':m,'bmax':bmax,'bwin':DAB if style=='dab' else BWT,'lwin':None}
    if style=='dab': p['l1']=0.02
    r=solve(ref,p,w=w); g=r
    pickle.dump(r,open(f'work/at_{style}_{mu}_{m:.0f}_{bmax}.pkl','wb')); e=events(r); json.dump(dict(lap=r['lap'],ev=e),open(f'work/at_{style}_{mu}_{m:.0f}_{bmax}.json','w'))
    print(style,'mu',mu,'m',m,'bmax',bmax,'lap',round(r['lap'],3),r['status'],'path',round(ln(r),1),'wall',round(r['wall'])); [print('   ',q) for q in e]
