"""Which braking style should a real driver use? Solve each style, then drive each one 400 times with human timing errors in the independent simulator."""
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
import numpy as np, pickle, json, os
W='/tmp/claude-0/s/193920598711/scratchpad/work/'
def mk(style):
    f=W+f'style_{style}.pkl'
    if os.path.exists(f): return pickle.load(open(f,'rb'))
    from ocp import resample_closed,solve; from final1 import w; from final4 import BWT; from mate6 import st,LB0
    F=pickle.load(open(W+'f5_1.295.pkl','rb')); ref=resample_closed(F['path'],.5,smooth=0.0015*len(F['path'])*0.02); a,b=st(386),st(404.5)
    D=[(st(205),st(221)),(st(346),st(364))]; kw=dict(trail20=dict(bmax=.2,bwin=BWT,l1=0),dab30=dict(bmax=.3,bwin=D,l1=.02),dab20=dict(bmax=.2,bwin=D,l1=.02),none=dict(bmax=.2,bwin=[],l1=0),dab20late=dict(bmax=.2,bwin=[(st(213.5),st(221)),(st(355),st(364))],l1=.02))[style]
    p={**F['p'],'mu':1.295,'m':219.,'lwin':None,**kw}; r=solve(ref,p,w=w)
    for tm in (.7,.9,.999):
        g=solve(ref,dict(p,lwin=[(-1,a),(b,LB0+5)],tmin_flat=tm,mu_init=2e-3),w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=200)
        if g['ok']: r=g
    pickle.dump(r,open(f,'wb')); return r
def drive(style,n=400):
    import verify as V; from attack import events
    r=mk(style); p=r['p']; P=r['path']; X=r['X']; seg=np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T); S=np.r_[0,np.cumsum(seg)]; L=S[-1]; S=S[:-1]
    Q=np.vstack([P[-3:],P,P[:3]]); th=np.unwrap(np.arctan2(*(np.gradient(Q,axis=0)[:,::-1]).T))[3:-3]; XY=P-P.mean(0); par=V.par.copy(); par[0]=p['m']; par[5]=p['mu']
    # events straight from this solution, on its own distance axis
    off=(X[:,6]<.93)|(X[:,7]>.02); EV=[]; i=0; N=len(S)
    while i<N:
        if off[i]:
            j=i
            while j<N and off[j]: j+=1
            I=np.arange(i,j); T_=r['dt'][I].sum()
            if T_>.15:
                br=X[I,7]*r['dt'][I]; imp=br.sum(); row=[S[i]-.3,S[min(j,N-1)]-3.5,0,0,0,0,0]
                if T_<1.0: row[2]=.05; row[1]+=.7
                if imp>.02:
                    B=I[X[I,7]>.03]; pk=float(np.round(X[I,7].max(),2)); b0=S[B[0]]-.4
                    if style=='trail20': row[3:]=[b0,pk,4.,S[B[-1]]-.6]
                    else: v=X[B[0],2]; row[3:]=[b0,pk,imp/pk*v*.93,imp/pk*v*.93+b0+.5]
                EV.append(row)
            i=j
        i+=1
    EV=np.array(EV,float); go=lambda e,nz=0.,sd=0,laps=2: V.run(XY,S,L,th,r['head'],X[:,5],X[:,4],X[:,2],X[:,3],e,par,laps,nz,sd,.03)
    ok=lambda o,l: (o[-1],np.abs(l[:,2]).max()) if len(l)>1000 and o[-1]>30 else (np.nan,9.)
    base=ok(*go(EV)); res=dict(style=style,model=round(r['lap'],3),sim=round(base[0],3),off=round(base[1],2),ev=EV.round(2).tolist())
    for sig,nz in ((.6,.004),(1.0,.008)):
        rng=np.random.default_rng(5); M=[]
        for k in range(n):
            e=EV.copy(); d=rng.normal(0,sig,(10,4))[:len(EV)]; f=np.clip(rng.normal(1,.35,10),.3,2)[:len(EV)]; e[:,0]+=d[:,0]; e[:,1]+=d[:,1]; bk=EV[:,4]>0; e[bk,3]+=d[bk,2]; e[bk,6]+=d[bk,2]; e[bk,4]*=f[bk]; M.append(ok(*go(e,nz,k)))
        M=np.array(M); bad=~np.isfinite(M[:,0])|(M[:,1]>2.); g=M[~bad,0]; res[f'mc{sig}']=dict(bad=round(100*bad.mean(),1),median=round(float(np.median(g)),2),p25=round(float(np.percentile(g,25)),2),p90=round(float(np.percentile(g,90)),2))
    json.dump(res,open(W+f'style_{style}.json','w')); print(json.dumps(res),flush=True)
if __name__=='__main__': drive(sys.argv[1],int(sys.argv[2]))
