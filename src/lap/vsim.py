"""Drive a solved plan in the independent simulator: at other grip levels, and with human timing errors."""
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
import numpy as np, pickle, json, verify as V
W='/tmp/claude-0/s/193920598711/scratchpad/work/'
f=sys.argv[1]; r=pickle.load(open(W+f+'.pkl','rb')); p=r['p']; P=r['path']; X=r['X']; seg=np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T); S=np.r_[0,np.cumsum(seg)]; L=S[-1]; S=S[:-1]
Q=np.vstack([P[-3:],P,P[:3]]); th=np.unwrap(np.arctan2(*(np.gradient(Q,axis=0)[:,::-1]).T))[3:-3]; XY=P-P.mean(0); par=V.par.copy(); par[0]=p['m']; par[5]=p['mu']; par[13]=p['vtop']; par[14]=p['hpw']
def events(dab=None):
    off=(X[:,6]<.93)|(X[:,7]>.02); EV=[]; i=0; N=len(S)
    while i<N:
        if off[i]:
            j=i
            while j<N and off[j]: j+=1
            I=np.arange(i,j); T_=r['dt'][I].sum()
            if T_>.15:
                imp=(X[I,7]*r['dt'][I]).sum(); row=[S[i]-.3,S[min(j,N-1)]-3.0,0,0,0,0,0]
                if imp>.02:
                    B=I[X[I,7]>.03]; pk=dab or float(np.round(X[I,7].max(),2)); v=X[B[0],2]; b0=S[B[0]]-.4; row[3:]=[b0,pk,imp/pk*v*.93,imp/pk*v*.93+b0+.5]
                EV.append(row)
            i=j
        i+=1
    return np.array(EV,float)
EV=events(.2 if 'dab' in f else None)
def go(e,mu=None,nz=0.,sd=0):
    q=par.copy(); 
    if mu: q[5]=mu
    o,l=V.run(XY,S,L,th,r['head'],X[:,5],X[:,4],X[:,2],X[:,3],e,q,2,nz,sd,.03); return (o[-1],np.abs(l[:,2]).max(),l) if len(l)>1000 and o[-1]>30 else (np.nan,9.,l)
a=go(EV); print(f,'model',round(r['lap'],3),'sim',round(a[0],3),'off-line max',round(a[1],2)); print('  events',EV.round(1).tolist())
for d in (0.,-2.,-4.): 
    e=EV.copy(); e[:,0]+=d; bk=e[:,4]>0; e[bk,3]+=d; e[bk,6]+=d
    print('  lift',f'{d:+.0f} m:',' '.join(f"mu {m:.2f}: {x[0]:.2f}s off {x[1]:.1f}m" for m in (p['mu']-.10,p['mu']-.06,p['mu']-.03,p['mu'],p['mu']+.05) for x in [go(e,m)]))
n=int(sys.argv[2]) if len(sys.argv)>2 else 200
for sig,nz in ((.6,.004),(1.0,.008)):
    rng=np.random.default_rng(5); M=[]
    for k in range(n):
        e=EV.copy(); d=rng.normal(0,sig,(10,4))[:len(EV)]; fz=np.clip(rng.normal(1,.35,10),.3,2)[:len(EV)]; e[:,0]+=d[:,0]; e[:,1]+=d[:,1]; bk=EV[:,4]>0; e[bk,3]+=d[bk,2]; e[bk,6]+=d[bk,2]; e[bk,4]*=fz[bk]; M.append(go(e,None,nz,k)[:2])
    M=np.array(M); bad=~np.isfinite(M[:,0])|(M[:,1]>2.); g=M[~bad,0]; print(f'  timing error {sig} m: spins/offs {100*bad.mean():.1f}%  median {np.median(g):.2f}  p90 {np.percentile(g,90):.2f}',flush=True)
