"""How open every point of kart and driver is to the sky and the surroundings (cosine weighted share of free directions), by ray casting: bake_kart_ao.py in.bin rows.bin out.bin [rays]
rows.bin = pose rows of the game (kpose.mjs), row 0 = driver at rest on the wheel. Swept tubes in the model are inside out: normals are turned outwards first. Points that lie inside another part take the light of their neighbours.
For karts without a driver the kart's own parts get a second value (bw.w)."""
import sys,gzip,json,struct,time,os,numpy as np; B='/work/game/'; sys.path[:0]=[B+'tools',B+'work']
import numba as nb; from gpk import Pack; from gpk_read import read; from ras import posed,oct_,un
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
nb.set_num_threads(int(os.environ.get('THREADS','2'))); src,rows,out=sys.argv[1:4]; RAYS=int(sys.argv[4]) if len(sys.argv)>4 else 160
@nb.njit(cache=True)
def build(lo,hi,ce):
    n=len(ce); idx=np.arange(n); N=2*n; mn=np.zeros((N,3)); mx=np.zeros((N,3)); L=np.full(N,-1); R=np.full(N,-1); st=np.zeros(N,np.int64); ct=np.zeros(N,np.int64); k=1; stack=[(0,0,n)]
    while stack:
        nd,a,b=stack.pop(); q=idx[a:b]; l=np.array([1e9,1e9,1e9]); h=-l; cl=l.copy(); ch=h.copy()
        for i in q:
            for d in range(3):
                l[d]=min(l[d],lo[i,d]); h[d]=max(h[d],hi[i,d]); cl[d]=min(cl[d],ce[i,d]); ch[d]=max(ch[d],ce[i,d])
        mn[nd]=l; mx[nd]=h
        if b-a<=4: st[nd]=a; ct[nd]=b-a; continue
        d=int(np.argmax(ch-cl)); o=np.argsort(ce[q,d]); idx[a:b]=q[o]; m=(a+b)//2; L[nd]=k; R[nd]=k+1; k+=2; stack.append((L[nd],a,m)); stack.append((R[nd],m,b))
    return idx,mn[:k],mx[:k],L[:k],R[:k],st[:k],ct[:k]
@nb.njit(cache=True)
def hit(o,d,V0,E1,E2,F,mn,mx,L,R,st,ct,tmin):
    """nearest hit: 0 free, 1 a surface from outside, 2 a closed part from inside"""
    iv=np.array([1/(x if abs(x)>1e-12 else 1e-12) for x in d]); best=1e9; res=0; stack=np.zeros(64,np.int64); sp=1
    while sp:
        sp-=1; n=stack[sp]; t0=tmin; t1=best
        for k in range(3):
            a=(mn[n,k]-o[k])*iv[k]; b=(mx[n,k]-o[k])*iv[k]
            if a>b: a,b=b,a
            t0=max(t0,a); t1=min(t1,b)
        if t0>t1: continue
        if L[n]>=0: stack[sp]=L[n]; stack[sp+1]=R[n]; sp+=2; continue
        for i in range(st[n],st[n]+ct[n]):
            e1=E1[i]; e2=E2[i]; hx=d[1]*e2[2]-d[2]*e2[1]; hy=d[2]*e2[0]-d[0]*e2[2]; hz=d[0]*e2[1]-d[1]*e2[0]; det=e1[0]*hx+e1[1]*hy+e1[2]*hz
            if abs(det)<1e-16: continue
            f=1/det; sx=o[0]-V0[i,0]; sy=o[1]-V0[i,1]; sz=o[2]-V0[i,2]; u=f*(sx*hx+sy*hy+sz*hz)
            if u<0 or u>1: continue
            qx=sy*e1[2]-sz*e1[1]; qy=sz*e1[0]-sx*e1[2]; qz=sx*e1[1]-sy*e1[0]; v=f*(d[0]*qx+d[1]*qy+d[2]*qz)
            if v<0 or u+v>1: continue
            t=f*(e2[0]*qx+e2[1]*qy+e2[2]*qz)
            if t>tmin and t<best: best=t; g=F[i]; res=2 if (g!=0 and (det*g)<0) else 1      # det>0: the ray meets the front of the triangle as wound
    return res
@nb.njit(parallel=True,cache=True)
def bake(P,N,V0,E1,E2,F,mn,mx,L,R,st,ct,rays,off):
    n=len(P); A=np.zeros(n); I=np.zeros(n); g=.6180339887498949
    for i in nb.prange(n):
        N_=N[i]; a=np.array([1.,0,0]) if abs(N_[0])<.8 else np.array([0,1.,0]); T=np.cross(a,N_); T/=np.sqrt((T*T).sum()); B=np.cross(N_,T); o=P[i]+N_*off; r0=(i*.7548776662466927)%1.; r1=(i*.5698402909980532)%1.; fr=0; ins=0
        for k in range(rays):
            u=(k+r0)/rays; ph=6.283185307179586*((k*g+r1)%1.); r=np.sqrt(u); z=np.sqrt(max(1-u,1e-6)); d=T*(r*np.cos(ph))+B*(r*np.sin(ph))+N_*z; h=hit(o,d,V0,E1,E2,F,mn,mx,L,R,st,ct,1e-5)
            if h==0: fr+=1
            elif h==2: ins+=1
        A[i]=fr/rays; I[i]=ins/rays
    return A,I
m,a=read(src); K=np.fromfile(rows,np.float32).reshape(-1,112,4).astype(float)[0]; t0=time.time()
P0=a['r_pos'].astype(float); nr=a['r_nrm'].astype(int); N0=un(oct_((nr[:,0]&255)|((nr[:,1]&255)<<8))); bo=a['r_bone'][:,0].astype(int); PR=np.zeros_like(P0); NR_=np.zeros_like(N0)
for b in np.unique(bo): i=bo==b; M=K[45+b*3:48+b*3]; PR[i]=P0[i]@M[:,:3].T+M[:,3]; NR_[i]=N0[i]@M[:,:3].T
PS,NS=posed(m,a,K); M=K[3:6]; PS=PS@M[:,:3].T+M[:,3]; NS=NS@M[:,:3].T; code=a['s_bone'][:,0].astype(int); TR=a['r_idx'].reshape(-1,3).astype(np.int64); TS=a['s_idx'].reshape(-1,3).astype(np.int64)
def orient(P,N,T,parts):
    """closed components and which way they are wound: +1 outwards, -1 inwards, 0 open. Normals turned outwards"""
    op_=[]; F=np.zeros(len(T)); N=N.copy(); W=np.zeros(len(P),np.int64); base=0; Lp=np.zeros(len(P),np.int64); nl=0
    for p in parts:
        s=slice(p['v0'],p['v0']+p['nv']); it=np.where((T[:,0]>=p['v0'])&(T[:,0]<p['v0']+p['nv']))[0]; V=P[s]; t=T[it]-p['v0']; w=np.unique(np.round(V*2e4).astype(np.int64),axis=0,return_inverse=True)[1].ravel(); W[s]=w+base; base+=w.max()+1; q=w[t]; k,l=connected_components(coo_matrix((np.ones(len(q)*2),(np.r_[q[:,0],q[:,1]],np.r_[q[:,1],q[:,2]])),shape=(w.max()+1,)*2),False); lt=l[q[:,0]]; vol=np.zeros(k); np.add.at(vol,lt,(V[t[:,0]]*np.cross(V[t[:,1]],V[t[:,2]])).sum(1)/6); e=np.sort(np.concatenate([q[:,[0,1]],q[:,[1,2]],q[:,[2,0]]]),1); ue,c=np.unique(e,axis=0,return_counts=True); op=np.zeros(k); np.add.at(op,l[ue[c==1][:,0]],1); sg=np.where(op==0,np.sign(vol),0); F[it]=sg[lt]
        fn=np.cross(V[t[:,1]]-V[t[:,0]],V[t[:,2]]-V[t[:,0]]); ag=np.zeros(k); np.add.at(ag,lt,(fn*N[s][t].sum(1)).sum(1)); turn=(sg!=0)&(np.sign(ag)*sg<0); N[s]=np.where(turn[l[w]][:,None],-N[s],N[s]); Lp[s]=l[w]+nl; op_+=[c_+nl for c_ in np.where(op>0)[0]]; nl+=k
    return F,N,W,Lp,op_
FR,NR_,WR,LR,OR=orient(PR,NR_,TR,m['parts']); FS,NS,WS,LS,OS=orient(PS,NS,TS,m['skin'])
nm=np.zeros(len(P0),int); PN=[p['name'] for p in m['parts']]; 
for k,p in enumerate(m['parts']): nm[p['v0']:p['v0']+p['nv']]=k
thin=np.isin(nm,[PN.index('kart_decals'),PN.index('kart_whip')]); drv=np.array([n.startswith('drv') for n in PN])[nm]; vis=nm==PN.index('drv_visor')
def scene(hide,driver=True):
    r=~thin[TR[:,0]]&~vis[TR[:,0]]; r&=driver|~drv[TR[:,0]]; V=[PR[TR[r]]]; F=[FR[r]]
    if driver: s=~np.isin(code[TS],hide).any(1); V.append(PS[TS[s]]); F.append(FS[s])
    V=np.concatenate(V); F=np.concatenate(F); ce=V.mean(1); ix,*bv=build(V.min(1),V.max(1),ce); V=V[ix]; return (V[:,0].copy(),V[:,1]-V[:,0],V[:,2]-V[:,0],F[ix],*bv)
def run(P,N,sc,rays=RAYS): return bake(np.ascontiguousarray(P),np.ascontiguousarray(N),*sc,rays,.0008)
def finish(A,I,W,T,sel,sm=1):
    """points buried in another part take the light of their neighbours; then one light smoothing"""
    n=W.max()+1; e=W[np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]])]; Q=coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(n,n)).tocsr(); Q.data[:]=1; ok=sel&(I<.45); c=np.bincount(W[ok],minlength=n); v=np.bincount(W[ok],A[ok],minlength=n)/np.maximum(c,1); kn=(c>0).astype(float); bur=int((sel&(I>=.45)).sum())
    for _ in range(12):
        q=Q@kn; g=(kn==0)&(q>0)
        if not g.any(): break
        s=Q@(v*kn); v=np.where(g,s/np.maximum(q,1),v); kn=np.maximum(kn,g)
    for _ in range(sm): v=.6*v+.4*(Q@(v*kn))/np.maximum(Q@kn,1)
    return v[W],bur
AR=np.zeros(len(P0)); IR=np.zeros(len(P0)); AS=np.zeros(len(PS)); IS=np.zeros(len(PS)); sa=scene([1,6,9,10]); 
# open shells (thin discs, caps) can have their normals the wrong way round too: when the given side sees nothing and the other side sees something, they are turned
oi=np.where(np.isin(LR,OR))[0]; a0,_=run(PR[oi],NR_[oi],sa,24); a1,_=run(PR[oi],-NR_[oi],sa,24); nl_=int(LR.max())+1; c0=np.bincount(LR[oi],minlength=nl_); m0=np.bincount(LR[oi],a0,minlength=nl_)/np.maximum(c0,1); m1=np.bincount(LR[oi],a1,minlength=nl_)/np.maximum(c0,1); tn=(c0>0)&(m0<.03)&(m1>.05)&(m1>4*m0); NR_[tn[LR]]*=-1; print('open shells',len(OR),'turned',int(tn.sum()),{PN[k]:int(len(np.unique(LR[tn[LR]&(nm==k)]))) for k in np.unique(nm[tn[LR]])})
a_,i_=run(PR,NR_,sa); AR,IR=a_,i_; print('kart',round(time.time()-t0,1),'s'); s=np.isin(code,[0,2,3,4,5,7,8]); AS[s],IS[s]=run(PS[s],NS[s],sa); sb=scene([5,7,8,10,3,4]); s=np.isin(code,[1,6,9]); AS[s],IS[s]=run(PS[s],NS[s],sb); sc_=scene([1,6,8,9]); s=code==10; AS[s],IS[s]=run(PS[s],NS[s],sc_)
r1,b1=finish(AR,IR,WR,TR,np.ones(len(AR),bool)); s1=np.zeros(len(AS)); b2=0
for grp in ([0,2,3,4,5,7,8],[1,6,9],[10]):
    q=np.isin(code,grp); v,b=finish(AS,IS,WS,TS[q[TS].all(1)],q,2); s1[q]=v[q]; b2+=b
sd=scene([],False); kq=~drv; r2=np.zeros(len(AR)); i2=np.zeros(len(AR)); r2[kq],i2[kq]=run(PR[kq],NR_[kq],sd,RAYS//2); r2,b3=finish(r2,i2,WR,TR[kq[TR].all(1)],kq); print('all',round(time.time()-t0,1),'s, buried points',b1,b2)
if 'drv_face' in PN:      # behind a clear visor
    for n in('drv_face','drv_glasses'): p=m['parts'][PN.index(n)]; i=slice(p['v0'],p['v0']+p['nv']); f=np.clip((P0[i,0]-.045)/.075,0,1); r1[i]=.20+.42*f*f*(3-2*f)
r1[thin&(nm==PN.index('kart_whip'))]=1; r2[thin&(nm==PN.index('kart_whip'))]=1
cr=a['r_col'].copy(); old=cr[:,3]/255.; cr[:,3]=np.round(np.clip(r1,0,1)*255); cs=a['s_col'].copy(); olds=cs[:,3]/255.; cs[:,3]=np.round(np.clip(s1,0,1)*255); bw=a['r_bw'].copy(); k0=bw[:,0]==0; bw[k0,3]=np.round(np.clip(r2,0,1)*255)[k0]
for k,n in enumerate(PN): i=nm==k; print('%-14s before %.2f %.2f %.2f  now %.2f %.2f %.2f  without driver %.2f'%(n,*np.percentile(old[i],[10,50,90]),*np.percentile(r1[i],[10,50,90]),np.median(r2[i])))
for p in m['skin']: i=slice(p['v0'],p['v0']+p['nv']); print('%-14s before %.2f %.2f %.2f  now %.2f %.2f %.2f'%(p['name'],*np.percentile(olds[i],[10,50,90]),*np.percentile(s1[i],[10,50,90])))
r=gzip.decompress(open(src,'rb').read()); k=struct.unpack('<I',r[4:8])[0]; h=json.loads(r[8:8+k]); b=r[8+k:]; pk=Pack(); pk.meta=h['meta']; new=dict(r_col=cr,s_col=cs,r_bw=bw)
for q in h['arrays']:
    if q['name'] in new: pk.add(q['name'],new[q['name']].astype(np.uint8)); continue
    d=b[q['off']:q['off']+q['len']]; e=dict(q); e['off']=pk.off; pk.a.append(e); pk.b.append(d); pk.off+=len(d)
pk.save(out)
