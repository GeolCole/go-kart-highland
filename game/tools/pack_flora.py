"""fl_*.npz -> assets/plants.bin : every leaf, needle, twig and stem piece of the film's plants as one small record (drawn by vertex pulling, any number of
records of a plant is a valid thinner version of it), grass-like blades as curved records, stones as meshes with levels of detail, and all plant positions."""
import sys,json,time,numpy as np; B='/work/'; W=B+'game/work/'; sys.path.insert(0,B+'game/tools'); from gpk import Pack,oct8,order; from simp import simplify
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components; t0=time.time(); rng=np.random.default_rng(1)
SP=['TUSSOCK','SHRUB_LOW','SHRUB_DARK','SHRUB_YELLOW','WEED','FLAX','STONE','BOULDER','CONIFER_SMALL','BROADLEAF_SMALL','GUM','PINE','CABBAGE','JUNIPER_LOW','CEDAR','LAWN']
KEEP={'SHRUB_LOW':12000,'SHRUB_DARK':15000,'SHRUB_YELLOW':14000,'CONIFER_SMALL':24000,'BROADLEAF_SMALL':24000,'GUM':27000,'PINE':32000,'JUNIPER_LOW':12000,'LAWN':9000}   # most leaves kept per variant
nz=lambda v: v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def onb(d):      # same construction as in the shader
    s=np.where(d[:,2]>=0,1.,-1.); a=-1/(s+d[:,2]); b=d[:,0]*d[:,1]*a; return np.c_[1+s*d[:,0]**2*a,s*b,-s*d[:,0]],np.c_[b,s+d[:,1]**2*a,-d[:,1]]
def part1by2(x): x=x.astype(np.int64)&1023; x=(x|(x<<16))&0x030000FF; x=(x|(x<<8))&0x0300F00F; x=(x|(x<<4))&0x030C30C3; return (x|(x<<2))&0x09249249
def morton(P,lo,hi): q=np.clip((P-lo)/np.maximum(hi-lo,1e-9)*1023,0,1023).astype(np.int64); return part1by2(q[:,0])|(part1by2(q[:,1])<<1)|(part1by2(q[:,2])<<2)
def occl(P,A,cell,nd=40,reach=None):
    """share of the sky dome that a point inside the plant still sees: leaf area on a grid, light dies away along rays"""
    lo=P.min(0)-cell*2; n=np.ceil((P.max(0)+cell*2-lo)/cell).astype(int)+1; g=np.zeros(n); i=((P-lo)/cell).astype(int); np.add.at(g,(i[:,0],i[:,1],i[:,2]),A); g=g/cell**3*.5       # extinction per metre
    k=np.arange(nd)+.5; z=1-k/nd*1.25; ph=k*2.39996; r=np.sqrt(np.clip(1-z*z,0,1)); D=np.c_[r*np.cos(ph),r*np.sin(ph),z]; w=np.clip(z,0,1)*.8+.35; w[z<0]*=.35; reach=reach or np.linalg.norm(n*cell)*.5; st=cell*1.0; m=int(min(reach/st,34)); out=np.zeros(len(P))
    for d,wi in zip(D,w):
        tau=np.zeros(len(P))
        for j in range(m): q=((P+d*(j*1.0+.9)*st-lo)/cell).astype(int); ok=((q>=0)&(q<n)).all(1); tau[ok]+=g[q[ok,0],q[ok,1],q[ok,2]]*st
        out+=wi*np.exp(-tau)
    return out/w.sum()
MATS=[]; MI={}
def matid(sp,name,inf):
    k=(sp,name)
    if k not in MI: t=inf['trans'][0] if inf['trans'] else 0.; g=inf['tgain'][0] if inf['tgain'] else (1,1,1); MI[k]=len(MATS); MATS.append([round(float(t),3)]+[round(float(x),3) for x in g])
    return MI[k]
def parse(V,T,M,C,mats,sp,infos):
    """small parts of a plant mesh -> (kind,base,tip,mid,width,taper,side,colour,mat,colour2) ; kind 0 leaf 1 twig/stem 2 needle 3 curved blade"""
    n=len(V); g=coo_matrix((np.ones(len(T)*2),(np.r_[T[:,0],T[:,1]],np.r_[T[:,1],T[:,2]])),(n,n)); k,l=connected_components(g,False); cv=np.bincount(l,minlength=k); ct=np.bincount(l[T[:,0]],minlength=k); cm=np.zeros(k,int); cm[l[T[:,0]]]=M; first=np.full(k,n); np.minimum.at(first,l,np.arange(n)); R=[]
    def add(kd,b,t,mid,w,tp,side,c,m,c2=None): R.append((np.full(len(b),kd),b,t,mid,w,tp,side,c,m,c if c2 is None else c2))
    for (mi,nv_,nt_) in sorted({(a,b,c) for a,b,c in zip(cm.tolist(),cv.tolist(),ct.tolist()) if c>0}):
        ids=np.where((cm==mi)&(cv==nv_)&(ct==nt_))[0]; f=first[ids]; nm=mats[mi]; mm=np.full(len(ids),matid(sp,nm,infos[nm])); tw='twig' in nm or 'bark' in nm or 'stalk' in nm; X=lambda i: V[f+i].astype(float); K=lambda i: C[f+i].astype(float)
        if nv_==3:
            P=np.stack([X(0),X(1),X(2)],1); e=np.stack([np.linalg.norm(P[:,1]-P[:,2],axis=1),np.linalg.norm(P[:,2]-P[:,0],axis=1),np.linalg.norm(P[:,0]-P[:,1],axis=1)],1); s=e.argmin(1); r=np.arange(len(ids)); a,b_,t=P[r,(s+1)%3],P[r,(s+2)%3],P[r,s]; add(2,(a+b_)/2,t,(a+b_)/4+t/2,e.min(1),np.zeros(len(ids)),nz(b_-a),(K(0)+K(1)+K(2))/3,mm)
        elif nv_==4 and tw: b,t=(X(0)+X(1))/2,(X(2)+X(3))/2; w=np.linalg.norm(X(1)-X(0),axis=1); add(1,b,t,(b+t)/2,w,np.linalg.norm(X(3)-X(2),axis=1)/np.maximum(w,1e-6),nz(X(1)-X(0)),K(0),mm)
        elif nv_==4: b,t=X(0),X(3); w=np.linalg.norm(X(2)-X(1),axis=1); add(0,b,t,(X(1)+X(2))/2,w,np.zeros(len(ids)),nz(X(2)-X(1)),(K(0)+K(1)+K(2)+K(3))/4,mm)
        elif nv_ in (17,26,14,20) and not tw:     # flax and cabbage tree: rows of three, last row closed to the tip
            nr=(nv_+1)//3; b=X(1); q=nr//2; md=X(q*3+1); t=X(nv_-1) if nv_%3==2 else X(nv_-2); w=np.max(np.stack([np.linalg.norm(X(i*3+2)-X(i*3),axis=1) for i in range(nr-1)],1),1); add(3,b,t,2*md-.5*(b+t),w,np.zeros(len(ids)),nz(X(q*3+2)-X(q*3)),K(1),mm,K(q*3+1))
        elif tw or nv_>30:
            s=nv_-nt_//2
            if s<3 or nv_%s: 
                print('   skip',nm,nv_,nt_,len(ids)) if nv_>60 else 0; continue
            m=nv_//s; Q=np.stack([V[f+i] for i in range(nv_)],1).reshape(len(ids),m,s,3).astype(float); c_=Q.mean(2); r=np.linalg.norm(Q-c_[:,:,None],axis=3).mean(2); L=np.linalg.norm(np.diff(c_,axis=1),axis=2); KC=np.stack([C[f+i] for i in range(nv_)],1).reshape(len(ids),m,s,3).mean(2)
            for j in range(len(ids)):      # join rings while the stem is nearly straight
                i=0
                while i<m-1:
                    e=i+1
                    while e<m-1 and np.linalg.norm(c_[j,e+1]-c_[j,i])>.985*L[j,i:e+1].sum() and L[j,i:e+1].sum()<max(9*r[j,i],.15): e+=1
                    b,t=c_[j,i:i+1],c_[j,e:e+1]; w=np.array([r[j,i]*2]); add(1,b,t,(b+t)/2,w,np.array([min(r[j,e]/max(r[j,i],1e-6),1.)]),np.array([[1.,0,0]]),KC[j,i:i+1],mm[:1]); i=e
        elif nv_%2==1 and nv_>=5:       # blade: pairs, then the tip
            sg=(nv_-1)//2; b,t=(X(0)+X(1))/2,X(nv_-1); PP=np.stack([(X(2*i)+X(2*i+1))/2 for i in range(sg)]+[t],1); h=sg/2; i0=int(h); fr=h-i0; md=PP[:,i0]*(1-fr)+PP[:,min(i0+1,sg)]*fr; w=np.max(np.stack([np.linalg.norm(X(2*i+1)-X(2*i),axis=1) for i in range(sg)],1),1); j=min(max(1,sg//2),sg-1)
            add(3 if sp!='LAWN' else 2,b,t,2*md-.5*(b+t),w,np.zeros(len(ids)),nz(X(2*j+1)-X(2*j)),K(0),mm,K(nv_-2))
        else: print('   unknown part',nm,nv_,nt_,len(ids))
    return [np.concatenate([np.atleast_1d(r[i]) for r in R]) for i in range(10)]
pk=Pack(); L1=[]; L2=[]; VAR=[]; off1=off2=0; q8=lambda x,m=255: np.clip(np.round(x*m),0,m).astype(np.uint8); sq=lambda c: np.round(np.sqrt(np.clip(c,0,1))*63).astype(np.int64)
for sp in SP:
    if sp in('STONE','BOULDER','CEDAR'): continue
    D=np.load(W+f'fl_{sp}.npz'); meta=json.loads(str(D['meta']))
    for i,o in enumerate(meta['objs']):
        kd,b,t,md,w,tp,side,c,m,c2=parse(D[f'{i}|V'],D[f'{i}|T'],D[f'{i}|M'],D[f'{i}|C'],o['mats'],sp,meta['mats']); L=np.linalg.norm(t-b,axis=1); area=L*w*np.where(kd==1,.75,.5); ctr=(b+t)/2; size=np.ptp(D[f'{i}|V'],0)
        ok=L>1e-5; kd,b,t,md,w,tp,side,c,m,c2,L,area,ctr=[x[ok] for x in (kd,b,t,md,w,tp,side,c,m,c2,L,area,ctr)]
        ao=occl(ctr,area,max(size.max()/46,.02)) if sp!='LAWN' else np.full(len(L),.8)
        if kd.max()==3:      # curved blades: tussock, weeds, flax, cabbage tree (their stems and seed heads become blades too)
            nb=len(L); lo,hi=D[f'{i}|V'].min(0),D[f'{i}|V'].max(0); o_=np.argsort(morton(ctr,lo,hi),kind='stable'); st=(kd==1)&(w>.02); o_=np.r_[o_[st[o_]],o_[~st[o_]]]
            L2.append([x[o_] for x in (kd,b,t,md,w,tp,side,c,m,c2,ao)]); VAR.append(dict(sp=sp,i=i,k=2,off=off2,n=nb,nb=int(st.sum()),N=nb,h=float(size[2]),r=float(np.linalg.norm(size[:2])/2),w=float(np.median(w)),L=float(np.median(L)))); off2+=nb
        else:
            big=(kd==1)&(w>.030 if sp!='LAWN' else np.zeros(len(w),bool)); rest=np.where(~big)[0]; k=min(len(rest),KEEP.get(sp,10**9))
            # outer leaves are seen, inner ones only make the plant dense: keep more of the outer ones and give every survivor the area it stands for
            p=np.clip(.35+ao[rest]*1.6,.35,1.5); s_=(rng.random(len(rest))**(1/p)); pick=rest[np.argsort(-s_)[:k]]; g=area[~big].sum()/max(area[pick].sum(),1e-12); gl=np.sqrt(g)
            lo,hi=b.min(0),b.max(0); pick=pick[np.argsort(morton(ctr[pick],lo,hi),kind='stable')]; bg=np.where(big)[0]; bg=bg[np.argsort(-area[bg])]; o_=np.r_[bg,pick]; f=np.r_[np.ones(len(bg)),np.full(len(pick),gl)]; tw=kd[o_]==1; b,t,md,w,L=[x[o_] for x in (b,t,md,w,L)]
            w2=w*np.where(tw,np.where(np.arange(len(o_))<len(bg),1,np.minimum(g,3.)),f); L2_=np.where(tw,1.,f); t=b+(t-b)*L2_[:,None]
            L1.append([kd[o_],b,t,w2,tp[o_],side[o_],c[o_],m[o_],ao[o_]]); VAR.append(dict(sp=sp,i=i,k=1,off=off1,n=len(o_),nb=len(bg),N=len(rest),h=float(size[2]),r=float(np.linalg.norm(size[:2])/2),w=float(np.median(w2[len(bg):])),L=float(np.median(L[len(bg):]*L2_[len(bg):])),g=float(g))); off1+=len(o_)
        print(sp,i,'parts',len(kd),'->',VAR[-1]['n'],'stems',VAR[-1]['nb'],'w %.4f L %.3f'%(VAR[-1]['w'],VAR[-1]['L']),'ao',np.percentile(ao,[5,50,95]).round(2),'kinds',np.bincount(kd),'%.0f s'%(time.time()-t0),flush=True)
# ---- straight records: 12-bit position in the plant's box, direction, roll, length, width, taper, colour, occlusion, kind+material
def boxes(L,kind):
    for v,r in zip([v for v in VAR if v['k']==kind],L): lo=np.minimum(r[1].min(0),r[2].min(0)); hi=np.maximum(r[1].max(0),r[2].max(0)); v['lo']=[round(float(x),4) for x in lo]; v['sc']=[round(float(x),5) for x in np.maximum(hi-lo,1e-3)]
boxes(L1,1); boxes(L2,2); lg=lambda z: np.clip(np.round((np.log2(np.maximum(z,1e-5))+12)*10),0,255).astype(np.uint8)
P=[];Dr=[];Q=[];Cc=[];K=[]
for v,(kd,b,t,w,tp,side,c,m,ao) in zip([v for v in VAR if v['k']==1],L1):
    d=t-b; L=np.linalg.norm(d,axis=1); d=d/L[:,None]; e=oct8(d); x,y=onb(d); ang=np.arctan2((side*y).sum(1),(side*x).sum(1))%np.pi
    P.append(np.round((b-v['lo'])/np.array(v['sc'])*4095).astype(np.uint16)); Dr.append(e); Q.append(np.c_[np.where(kd==1,np.round(tp*31),np.round(ang/np.pi*31)).astype(np.uint8),lg(L),lg(w)]); Cc.append(np.c_[sq(c),np.round(np.clip(ao,0,1)*63)].astype(np.uint8)); K.append((kd*64+m).astype(np.uint8))
for n_,x in (('l1_p',P),('l1_d',Dr),('l1_q',Q),('l1_c',Cc),('l1_k',K)): pk.add(n_,np.concatenate(x))
P=[];M_=[];S_=[];Cc=[];K=[];W_=[]
for v,(kd,b,t,md,w,tp,side,c,m,c2,ao) in zip([v for v in VAR if v['k']==2],L2):
    f=lambda z: np.round((z-v['lo'])/np.array(v['sc'])*4095).clip(-32768,32767).astype(np.int16)
    P.append(f(b)); M_.append(np.c_[f(md),f(t)]); S_.append(oct8(side)); Cc.append(np.c_[sq(c),sq(c2),np.round(np.clip(ao,0,1)*63)].astype(np.uint8)); K.append((kd*64+m).astype(np.uint8)); W_.append(lg(w))
for n_,x in (('l2_p',P),('l2_m',M_),('l2_s',S_),('l2_c',Cc),('l2_k',K),('l2_w',W_)): pk.add(n_,np.concatenate(x))
# ---- stones and boulders: meshes with levels of detail
MS=[]; mv=[];mn=[];mc=[];mi=[];vo=io=0
nd=np.load(W+'near_dump.npz')
def lods(name,V,T,C,tg):
    global vo,io; o=[]; u,inv=np.unique(np.round(V*1e5).astype(np.int64),axis=0,return_inverse=True); inv=inv.ravel(); V2=np.zeros((len(u),3)); V2[inv]=V; C2=np.zeros((len(u),3)); C2[inv]=C; T=inv[T]; T=T[(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2])]; fn=np.cross(V2[T[:,1]]-V2[T[:,0]],V2[T[:,2]]-V2[T[:,0]]); N=np.zeros_like(V2); [np.add.at(N,T[:,k],fn) for k in range(3)]; N=nz(N); R=np.abs(V2).max()
    for n in tg:
        if n>=len(T): k,F=np.arange(len(V2)),T
        else: k,F=simplify(V2,T,n,1.,tag='st')
        q,F2=order(V2[k],F); k=k[q]; mv.append(np.round(V2[k]/R*32767).astype(np.int16)); mn.append(oct8(N[k])); mc.append(np.round(np.sqrt(np.clip(C2[k],0,1))*255).astype(np.uint8)); mi.append((F2+0).astype(np.uint16)); o.append([vo,len(k),io,len(F2)*3]); vo+=len(k); io+=len(F2)*3
    MS.append(dict(name=name,R=round(float(R),5),lod=o)); print(name,'R %.3f'%R,[x[3]//3 for x in o],'col',C2.mean(0).round(3),flush=True)
for sp,tg in (('STONE',(420,120,40,14)),('BOULDER',(3600,1000,280,70))):
    D=np.load(W+f'fl_{sp}.npz'); meta=json.loads(str(D['meta']))
    for i,o in enumerate(meta['objs']): lods(sp+str(i),D[f'{i}|V'].astype(float),D[f'{i}|T'],D[f'{i}|C'].astype(float),tg)
for n in [k[:-2] for k in nd.files if k.startswith('LIT_') and k.endswith('|V')]: V,T=nd[n+'|V'].astype(float),nd[n+'|T']; lods(n,V,T,np.full((len(V),3),.3),((32,12) if n.endswith('s') else (32,8)))
for n_,x in (('ms_v',mv),('ms_n',mn),('ms_c',mc),('ms_i',mi)): x=np.concatenate(x); pk.add(n_,x.reshape(-1,1) if n_=='ms_i' else x)
# ---- positions, exactly as in the film
sys.path.insert(0,B+'scene/near'); Gh=np.load(B+'scene/near/gheight.npy')
def gz(x,y): u=np.clip((x+125)/.3,0,Gh.shape[1]-1.001); v=np.clip((y+118)/.3,0,Gh.shape[0]-1.001); i=u.astype(int); j=v.astype(int); a=u-i; b=v-j; return (Gh[j,i]*(1-a)+Gh[j,i+1]*a)*(1-b)+(Gh[j+1,i]*(1-a)+Gh[j+1,i+1]*a)*b
ALLOW={'SHRUB_DARK':(0,2,3,4),'SHRUB_LOW':(0,1,2,3,4),'FLAX':(0,1,2),'BROADLEAF_SMALL':(0,1,3)}; BIG={'SHRUB_DARK':(3,4,5,6)}; NV={'STONE':8,'BOULDER':4,**{sp:sum(v['sp']==sp for v in VAR) for sp in SP if any(v['sp']==sp for v in VAR)}}
A=np.load(B+'scene/near/plants_v2.npy'); r3=np.random.default_rng(3); IN=[]; vid={(v['sp'],v['i']):k for k,v in enumerate(VAR)}; mid={m['name']:k for k,m in enumerate(MS)}
for nm in [SP[i] for i in np.unique(A[:,2]).astype(int)]:
    q=A[A[:,2]==SP.index(nm)]; n=len(q); k=NV[nm]; al=[v for v in ALLOW.get(nm,range(k)) if v<k] or list(range(k)); vi=np.where(q[:,5]>=0,q[:,5],r3.choice(al,n)).astype(int)%k; big=np.isin(vi,BIG.get(nm,())) & (q[:,5]<0); q=q.copy(); q[:,3]*=np.where(big,.58,1.); wx=1.22 if nm=='GUM' else 1.; z=gz(q[:,0],q[:,1])-(.02 if nm not in ('STONE','BOULDER') else .0); tilt=r3.normal(0,.05 if nm not in ('STONE','BOULDER','GUM','PINE') else (.5 if nm=='STONE' else .02),(n,2)); sx=q[:,3]*wx*r3.uniform(.93,1.07,n); sy=q[:,3]*wx*r3.uniform(.93,1.07,n); sz=q[:,3]*r3.uniform(.9,1.1,n)
    IN.append((nm in('STONE','BOULDER'),np.c_[q[:,:2],z,tilt,q[:,4]%(2*np.pi),(sx+sy)/2,sz],np.array([mid[nm+str(i)] if nm in('STONE','BOULDER') else vid[nm,i] for i in vi])))
li=nd['LITTER|idx']; names=[m['name'] for m in MS if m['name'].startswith('LIT_')]; X=nd['LITTER|V']; r=nd['LITTER|rot']; s=nd['LITTER|scl']; s=s if s.ndim==2 else np.repeat(s[:,None],3,1); IN.append((True,np.c_[X,r[:,0]%(2*np.pi),r[:,1]%(2*np.pi),r[:,2]%(2*np.pi),s[:,:2].mean(1),s[:,2]],np.array([mid[names[i%len(names)]] for i in li])))
for st,pre in ((False,'p'),(True,'s')):
    X=np.concatenate([x[1] for x in IN if x[0]==st]); v=np.concatenate([x[2] for x in IN if x[0]==st]); cell=np.floor((X[:,0]+140)/8).astype(int)+np.floor((X[:,1]+130)/8).astype(int)*64; o=np.lexsort((X[:,0],v,cell)); X,v,cell=X[o],v[o],cell[o]; X[:,3:6]=(X[:,3:6]+np.pi)%(2*np.pi)-np.pi
    pk.quant(pre+'i_pos',X[:,:3],16); pk.quant(pre+'i_rot',X[:,3:6],8,[-np.pi]*3,[np.pi]*3); pk.quant(pre+'i_scl',np.log(np.maximum(X[:,6:8],1e-3)),8); pk.add(pre+'i_var',v.astype(np.uint8)); u,f,c=np.unique(cell,return_index=True,return_counts=True); pk.add(pre+'i_cell',np.c_[f,c].astype(np.uint32)); print(pre,'instances',len(X),'cells',len(u))
for v in VAR:
    for k_ in ('h','r','w','L','g'):
        if k_ in v: v[k_]=round(v[k_],5)
pk.meta.update(var=VAR,mats=MATS,mesh=MS,n1=off1,n2=off2); pk.save(B+'game/gdev/assets/plants.bin'); print('straight',off1,'curved',off2,'mats',len(MATS),'%.0f s'%(time.time()-t0))
