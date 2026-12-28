# sub-pixel barrier-face tracing on unrolled strips (dynamic programming), two surveys, iterate centreline
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
from digit1 import *
from scipy.ndimage import gaussian_filter1d, median_filter
import json
def lum(S): return S@np.array([.299,.587,.114])
def dp(cost,maxstep=2,lam=0.6):
    N,M=cost.shape; C=np.full((N,M),1e9); B=np.zeros((N,M),int); C[0]=cost[0]
    for i in range(1,N):
        best=np.full(M,1e9); arg=np.zeros(M,int)
        for k in range(-maxstep,maxstep+1):
            sh=np.full(M,1e9)
            if k>=0: sh[k:]=C[i-1][:M-k] if k else C[i-1]
            else: sh[:k]=C[i-1][-k:]
            v=sh+lam*abs(k); m=v<best; best[m]=v[m]; arg[m]=(np.arange(M)-k)[m]
        C[i]=cost[i]+best; B[i]=arg
    j=int(np.argmin(C[-1])); path=[j]
    for i in range(N-1,0,-1): j=B[i][j]; path.append(j)
    return np.array(path[::-1])
def edges(which,p,d,half=8,dn=0.05):
    n,S=strip(which,p,d,half,dn); Y=lum(S); Y=gaussian_filter1d(Y,1.2,axis=1)
    G=np.gradient(Y,dn,axis=1)           # d lum / dn ; left(+n) edge: bright->dark => G<0 ; right edge going to -n: bright->dark => G>0
    # darkness just outside & brightness just inside
    k=int(0.25/dn); out={}
    for side in ('L','R'):
        g=-G if side=='L' else G
        dark=np.roll(Y,-k,1) if side=='L' else np.roll(Y,k,1)
        brt=np.roll(Y,2*k,1) if side=='L' else np.roll(Y,-2*k,1)
        c=-np.clip(g,0,350)/350*3 + (dark/90)*0.9 + np.clip((165-brt)/60,0,1.5)*1.2
        m=(n<1.2)|(n>6.8) if side=='L' else (n>-1.2)|(n<-6.8)
        c=np.where(m[None],50,c)
        N=len(p); cc=np.vstack([c[-120:],c,c[:120]])          # periodic wrap
        path=dp(cc)[120:-120]
        # sub-pixel parabola on gradient
        e=np.empty(N)
        for i,j in enumerate(path):
            j0=int(np.clip(j,1,len(n)-2)); w=slice(max(1,j0-3),min(len(n)-1,j0+4)); jj=w.start+int(np.argmax(g[i,w]))
            jj=int(np.clip(jj,1,len(n)-2)); a,b,cg=g[i,jj-1],g[i,jj],g[i,jj+1]; den=a-2*b+cg
            e[i]=n[jj]+(0.5*(a-cg)/den*dn if abs(den)>1e-6 else 0)
        out[side]=e
    return n,S,out
if __name__=='__main__':
    P=seed_xy(); ds=0.25
    p,d,ss,L=closed_spline(P,smooth=20,ds=ds)
    for it in range(4):
        n,S,E=edges('26',p,d)
        eL=median_filter(E['L'],9,mode='wrap'); eR=median_filter(E['R'],9,mode='wrap')
        mid=(eL+eR)/2; mid=gaussian_filter1d(mid,6,mode='wrap')
        nx=np.c_[-d[:,1],d[:,0]]; q=p+mid[:,None]*nx
        p,d,ss,L=closed_spline(q[::6],smooth=0.6,ds=ds); print('iter',it,'length',round(L,2),'max |mid|',round(abs(mid).max(),3))
    res={}
    for w in ('23','26'):
        n,S,E=edges(w,p,d); res[w]=E; res[w+'S']=S
    np.savez('work/dig.npz',p=p,d=d,ss=ss,L=L,n=n,L23=res['23']['L'],R23=res['23']['R'],L26=res['26']['L'],R26=res['26']['R'],S23=res['23S'].astype(np.float32),S26=res['26S'].astype(np.float32))
    for s in 'LR':
        df=res['26'][s]-res['23'][s]; print(s,'26-23 diff median',np.round(np.median(df),3),'MAD',np.round(np.median(abs(df-np.median(df))),3),'p95',np.round(np.percentile(abs(df),95),3))
    w=res['26']['L']-res['26']['R']; print('width 26: median',np.median(w),'p5,p95',np.percentile(w,[5,95]))
    # overlay picture
    for w in ('23','26'):
        S=res[w+'S']; im=np.clip(S.transpose(1,0,2)[::-1],0,255).astype(np.uint8).copy(); H=im.shape[0]
        for side,col in (('L',(255,0,0)),('R',(0,120,255))):
            r=np.round((n[-1]-res[w][side])/(n[1]-n[0])).astype(int); im[np.clip(r,0,H-1),np.arange(len(r))]=col
        k=len(p)//3+1; rows=[im[:,i*k:(i+1)*k] for i in range(3)]; m=max(r.shape[1] for r in rows)
        rows=[np.pad(r,((0,10),(0,m-r.shape[1]),(0,0)),constant_values=255) for r in rows]
        Image.fromarray(np.vstack(rows)).resize((m*2,sum(r.shape[0] for r in rows)),Image.LANCZOS).save(f'work/edge{w}.jpg',quality=93)
