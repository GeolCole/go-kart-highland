"""Track surface, walls and ground of the near field -> assets/near.bin"""
import sys,json,pickle,shapely,cv2,time,numpy as np; t0_=time.time(); TI=lambda q:print('   ',q,'%.0f s'%(time.time()-t0_),flush=True); B='/work/'; sys.path[:0]=[B+'game/tools',B+'py']; from gpk import Pack,oct8,order; from simp import simplify
D=np.load(B+'game/work/near_dump.npz'); g=lambda n,k: D[n+'|'+k]; pk=Pack(); u8=lambda x: np.round(np.clip(x,0,1)*255).astype(np.uint8)
import plandata as PD
# instances
P,R,S,I=[g('TYRES',k) for k in ('V','rot','scl','idx')]; A=np.load(B+'scene/near/walls.npz')['A']; o=np.lexsort((np.round(P[:,1]/6),np.round(P[:,0]/6))); print('tyres',len(P),'tilt',np.abs(R[:,:2]).max().round(3),'scl',S.min(0).round(3),S.max(0).round(3))
pk.quant('ty_pos',P[o,:2],16); pk.quant('ty_rot',np.c_[R[o,:2],R[o,2]%(2*np.pi)],8); pk.quant('ty_scl',S[o],8); pk.add('ty_idx',np.c_[I[o].astype(np.uint8),np.clip(A[o,2],0,9).astype(np.uint8),A[o,3].astype(np.uint8)])
P,R,S,I=[g('BOLTS',k) for k in ('V','rot','scl','idx')]; pk.quant('bo_pos',P,16); pk.quant('bo_rot',np.c_[R[:,0],R[:,2]%(2*np.pi)],8); pk.quant('bo_scl',S[:,:1],8); pk.add('bo_idx',I.astype(np.uint8)[:,None])
# belts: rings of 13 points every 10 cm -> every 20 cm, 9 points
V=g('BELTS','V').reshape(-1,13,3); U=g('BELTS','UV').reshape(-1,13,2); s=U[:,0,0]; n=len(V); br=np.where((np.abs(np.diff(s)-.1)>.02)|(np.linalg.norm(np.diff(V[:,0,:2],axis=0),axis=1)>.25))[0]+1; st=np.r_[0,br]; en=np.r_[br,n]; print('belt pieces',len(st)); keep=[0,2,4,6,7,8,9,10,12]; rows=[];pc=[]
for k,(a,b) in enumerate(zip(st,en)):
    q=np.unique(np.r_[np.arange(a,b,2),b-1]); rows.append(q); pc.append(len(q))
q=np.concatenate(rows); pk.quant('be_pos',V[q][:,keep].reshape(-1,3),16); pk.add('be_s',s[q].astype(np.float32)[:,None]); pk.add('be_piece',np.array(pc,np.uint16)[:,None]); pk.meta['belt_ring']=len(keep); print('belt rings',len(q))
v=g('POSTS','V'); pk.quant('po_pos',v,16); pk.add('po_idx',g('POSTS','T').astype(np.uint16))
# concrete with the coordinates of the racing line and slabs
def surf(tag,name,cols):
    v=g(name,'V'); t=g(name,'T'); a,b,c=v[t[:,0]],v[t[:,1]],v[t[:,2]]; fl=np.cross(b-a,c-a)[:,2]<0; t=t.copy(); t[fl]=t[fl][:,::-1]; pk.quant(tag+'_pos',v[:,:2],16); pk.add(tag+'_idx',t.astype(np.uint16) if len(v)<65536 else t.astype(np.uint32))
    if v[:,2].max()-v[:,2].min()>1e-4: pk.quant(tag+'_z',v[:,2:],8)
    pk.add(tag+'_at',np.stack([g(name,k) for k in cols],1).astype(np.float32)) if cols else None
surf('co','CONCRETE_TRACK',['ln','ls','ju','jw','js','jn','edge'])
# slabs and asphalt as exact polygons (triangles of the film scene), equal points joined
ND=B+'scene/near/'; from PIL import Image
def poly(tag,parts,at):
    V=[];F=[];Z=[];k=0
    for nm,z in parts:
        for v,f in pickle.load(open(ND+f'poly_{nm}.pkl','rb')): V.append(v); Z.append(np.full(len(v),z)); F.append(f+k); k+=len(v)
    V=np.vstack(V); F=np.vstack(F); Z=np.concatenate(Z); u,i=np.unique(np.round(np.c_[V,Z*100],4),axis=0,return_inverse=True); F=i.ravel()[F]; V=u[:,:2]; Z=u[:,2]/100; a,b,c=V[F[:,0]],V[F[:,1]],V[F[:,2]]; ar=(b-a)[:,0]*(c-a)[:,1]-(b-a)[:,1]*(c-a)[:,0]; F=np.where(ar[:,None]<0,F[:,::-1],F)[np.abs(ar)>1e-7]; o,F=order(np.c_[V,Z],F); V=V[o]; Z=Z[o]
    pk.quant(tag+'_pos',V,16); pk.quant(tag+'_z',Z[:,None],8); pk.add(tag+'_idx',F.astype(np.uint16) if len(V)<65536 else F.astype(np.uint32)); print(tag,len(V),'points',len(F),'triangles')
    if at: pk.add(tag+'_at',np.c_[(V[:,0]*.97+V[:,1]*.24)/6.3,V[:,0]*.97+V[:,1]*.24].astype(np.float32))
poly('pc',[('conc',-.004),('gaps',-.0105)],1); poly('pa',[('asph',-.010)],0); surf('a0','ASPHALT_STRIP',['edge']); surf('a1','ASPHALT_STRIP.001',['edge'])
# ground relief: thinned height field, denser near the track
G=np.load(B+'scene/near/gheight.npy').astype(float); x=np.arange(G.shape[1])*.3-125; y=np.arange(G.shape[0])*.3-118; X,Y=np.meshgrid(x,y); L1,hard,base,PA=pickle.load(open(ND+'edges.pkl','rb'))
# signed distance to the lawn outline, 10 cm grid, +-.5 m in 8 bits; stones and bark stay as they are
from scipy.spatial import cKDTree; bd=L1.boundary; ln_=[g_ for g_ in getattr(bd,'geoms',[bd])]; Q=np.vstack([shapely.get_coordinates(shapely.line_interpolate_point(g_,np.arange(0,g_.length,.015))) for g_ in ln_]); Q=Q[(Q[:,0]>-124.8)&(Q[:,0]<174.8)&(Q[:,1]>-117.8)&(Q[:,1]<124.8)]; tQ=cKDTree(Q)
kc=cv2.imread(ND+'tex/gclass.png')[...,::-1].copy(); hh,ww=kc.shape[:2]; px=lambda x,y:np.c_[(x+125)/300*ww-.5,(1-(y+118)/243)*hh-.5]; m=np.zeros((hh,ww),np.uint8)
for g_ in getattr(L1,'geoms',[L1]):
    cv2.fillPoly(m,[np.round(px(*np.array(r.coords).T)*16).astype(np.int32) for r in [g_.exterior,*g_.interiors]],1,shift=4)
TI('outline'); jj,ii=np.nonzero(cv2.dilate(m,np.ones((13,13)))!=cv2.erode(m,np.ones((13,13)))); q_=np.c_[(ii+.5)/ww*300-125,(1-(jj+.5)/hh)*243-118]; d_=tQ.query(q_,workers=2)[0]; ins=m[jj,ii]>0; e_=d_<.16; shapely.prepare(L1); ins[e_]=shapely.contains_xy(L1,q_[e_,0],q_[e_,1]); sd=np.where(m>0,.5,-.5).astype(np.float32); sd[jj,ii]=np.clip(np.where(ins,d_,-d_),-.5,.5); kc[...,0]=np.round(128+sd*254).clip(0,255); np.save(B+'game/work/lawn_sdf.npy',sd)
TI('distance'); Image.fromarray(kc).save(B+'game/gdev/assets/tex/gclass.avif',quality=72,subsampling='4:4:4',speed=7,max_threads=3); Image.fromarray(cv2.imread(ND+'tex/ground.png')[...,::-1]).save(B+'game/gdev/assets/tex/ground.avif',quality=62,subsampling='4:4:4',speed=7,max_threads=3)
TI('pictures')
# height: turf meets the slabs flush instead of sinking under them
pts=np.c_[X.ravel(),Y.ravel()]; sG=lambda im:im[np.clip(((1-(Y+118)/243)*hh).astype(int),0,hh-1),np.clip(((X+125)/300*ww).astype(int),0,ww-1)]; near_l=cv2.dilate(m,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(11,11))); mh=np.zeros((hh,ww),np.uint8)
for g_ in getattr(hard,'geoms',[hard]):
    if g_.geom_type!='Polygon': continue
    t_=np.zeros_like(mh) if len(g_.interiors) else mh; cv2.fillPoly(t_,[np.round(px(*np.array(r.coords).T)*16).astype(np.int32) for r in [g_.exterior,*g_.interiors]],1,shift=4); mh|=t_
dh=sG(cv2.distanceTransform(1-mh,cv2.DIST_L2,5)*.1); G0=G.copy(); G=np.where((sG(near_l)>0)&(dh<.95),np.maximum(G,-.0145),G); print('raised by turf',int((G>G0+1e-4).sum()))
from scipy.spatial import cKDTree; d=np.minimum(cKDTree(PD.left).query(np.c_[X.ravel(),Y.ravel()])[0],cKDTree(PD.right).query(np.c_[X.ravel(),Y.ravel()])[0]).reshape(X.shape); w=1/np.clip(1+np.maximum(d-6,0)/9,1,9)
vv=np.c_[X.ravel(),Y.ravel(),G.ravel()]; k=len(x); i=(np.arange(len(y)-1)[:,None]*k+np.arange(k-1)[None]).ravel(); F=np.r_[np.c_[i,i+1,i+k+1],np.c_[i,i+k+1,i+k]]
VS=vv.copy(); VS[:,2]*=(3*w*(1+2.5*np.exp(-(dh/1.1)**2))).ravel(); u,T=simplify(VS,F,int(sys.argv[1]) if len(sys.argv)>1 else 130000,.002,tag='gr'); gy,gx=np.gradient(G,.3); nn=np.c_[-gx.ravel(),-gy.ravel(),np.ones(G.size)]; nn/=np.linalg.norm(nn,axis=1)[:,None]; gv,gn,gt=vv[u],nn[u],T
TI('relief'); fz=np.load(ND+'fillet.npz'); fv=fz['V'].astype(float); fq=fz['F'][:,:4]; ft=np.r_[fq[:,[0,1,2]],fq[:,[0,2,3]]]; a,b,c=fv[ft[:,0]],fv[ft[:,1]],fv[ft[:,2]]; f_=np.cross(b-a,c-a); ft=np.where(f_[:,2:3]<0,ft[:,::-1],ft); fn=np.zeros_like(fv); [np.add.at(fn,ft[:,k_],np.where(f_[:,2:3]<0,-f_,f_)) for k_ in range(3)]; fn/=np.maximum(np.linalg.norm(fn,axis=1)[:,None],1e-9); FS_=fv.copy(); FS_[:,2]*=3; fu,ft=simplify(FS_,ft,24000,.006,tag='fi'); print('soil edges',len(fu),len(ft)); gt=np.vstack([gt,ft+len(gv)]); gv=np.vstack([gv,fv[fu]]); gn=np.vstack([gn,fn[fu]])
o,T=order(gv,gt); pk.quant('gr_pos',gv[o],16); pk.add('gr_nrm',oct8(gn[o])); pk.add('gr_idx',T.astype(np.uint32).reshape(-1,1)); print('ground',len(o),len(T))
h=G; pk.quant('gh',np.round(h.reshape(-1,1)/.0008)*.0008,16); pk.meta['gh']=dict(w=h.shape[1],h=h.shape[0],x0=-125.,y0=-118.,st=.3)
# turf tiles on a regular grid wherever there is lawn; each blade is kept or dropped in the shader by the outline at its root
rg=np.random.default_rng(77); gx_,gy_=np.meshgrid(np.arange(-100,122,1.10),np.arange(-100,118,1.10)); q=np.c_[gx_.ravel(),gy_.ravel()]; dT=np.minimum(cKDTree(PD.left).query(q)[0],cKDTree(PD.right).query(q)[0]); q=q[dT<62]; cv=np.zeros(len(q))
for a_ in np.linspace(-.6,.6,9):
    for b_ in np.linspace(-.6,.6,9): p_=px(q[:,0]+a_,q[:,1]+b_); cv+=m[np.clip(np.round(p_[:,1]).astype(int),0,hh-1),np.clip(np.round(p_[:,0]).astype(int),0,ww-1)]
q=q[cv>0]; print('turf tiles',len(q),'of them cut',int((cv[cv>0]<81).sum())); k_=len(q); cl_=np.round(q[:,1]/6)*1000+np.round(q[:,0]/6); o_=np.argsort(cl_,kind='stable'); q=q[o_]; pk.quant('lw_pos',q,16); pk.quant('lw_yaw',(rg.integers(0,4,k_)*np.pi/2)[:,None],8,0,2*np.pi); pk.quant('lw_h',rg.uniform(.85,1.05,k_)[:,None],8); pk.add('lw_t',np.c_[np.zeros(k_,np.uint8),rg.choice(4,k_,p=(.35,.30,.25,.10)).astype(np.uint8)])
pk.save(B+'game/gdev/assets/near.bin')
# track data for the shader
m=dict(L=PD.L,act=[dict(kind=a['kind'],lift=a['lift'],full=a['full'],on=a.get('on',-1),off=a.get('off',-1)) for a in PD.ACT]); json.dump(m,open(B+'game/work/track.json','w')); print(m)
