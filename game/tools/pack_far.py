"""Sky, far terrain, valley floor, tree belts and buildings beyond the track -> assets/far.bin + cloud texture"""
import sys,os,json,numpy as np,cv2,OpenEXR; from PIL import Image; B='/work/'; sys.path[:0]=[B+'game/tools',B+'py']; from gpk import Pack,oct8,order; from simp import simplify
pk=Pack(); W=B+'game/work/'
# --- clear sky without the disc: log2 coded, 512 x 256 full sphere
a=np.load(W+'sky_clear.npy'); a=cv2.resize(a,(512,256),interpolation=cv2.INTER_AREA); LO,HI=-9.,5.; q=np.round((np.log2(np.maximum(a,2.**LO))-LO)/(HI-LO)*65535).astype(np.uint16); pk.add('sky',q.reshape(-1,3)); pk.meta['sky']=dict(w=512,h=256,lo=LO,hi=HI)
# spherical harmonics of the sky light (E/pi) from the panorama, upper half only
h,w=a.shape[:2]; el=(.5-(np.arange(h)+.5)/h)*np.pi; az=((np.arange(w)+.5)/w-.5)*2*np.pi; EL,AZ=np.meshgrid(el,az,indexing='ij'); d=np.stack([np.sin(AZ)*np.cos(EL),np.cos(AZ)*np.cos(EL),np.sin(EL)],-1); dw=np.cos(EL)*(np.pi/h)*(2*np.pi/w)
Yf=lambda d: np.stack([.282095+0*d[...,0],.488603*d[...,1],.488603*d[...,2],.488603*d[...,0],1.092548*d[...,0]*d[...,1],1.092548*d[...,1]*d[...,2],.315392*(3*d[...,2]**2-1),1.092548*d[...,0]*d[...,2],.546274*(d[...,0]**2-d[...,1]**2)],-1)
up=(d[...,2]>0)[...,None]; Lm=np.einsum('ijk,ijc,ij->kc',Yf(d),a*up,dw); Al=np.array([np.pi]+[2.094395]*3+[.785398]*5)[:,None]/np.pi; SH=Lm*Al; pk.meta['sh']=np.round(SH,5).tolist()
for n,v in (('up',(0,0,1)),('south',(0,-1,0)),('north',(0,1,0)),('east',(1,0,0)),('west',(-1,0,0)),('down',(0,0,-1))): print('sky E/pi',n,(Yf(np.array(v,float))@SH).round(3))
# --- haze colour round the horizon
def horizon_lut(n=32,el=(0.4,1.6)):
    a=np.load(B+'scene/backdrop/data/sky_pano.npy'); k0,k1=[int((e+90)/180*720) for e in el]; row=a[k0:k1+1].mean(0); out=[]
    for i in range(n):
        phi=i/(n-1)*180; cs=[]
        for s in (1,-1): az=(254+s*phi)%360; u=((az/360+.5)%1)*1440-.5; i0=int(np.floor(u))%1440; f=u-np.floor(u); cs.append(row[i0]*(1-f)+row[(i0+1)%1440]*f)
        out.append(np.mean(cs,0))
    return np.array(out)
pk.meta['haze']=np.round(horizon_lut(),4).tolist()
# --- clouds
with OpenEXR.File(B+'scene/backdrop/tex/sky_clouds.exr') as f: c=np.asarray(f.channels()['RGBA'].pixels,np.float32)
al=c[...,3]; print('clouds',c.shape,'max',c.max(),'alpha max',al.max()); rad=np.where(al[...,None]>1e-3,c[...,:3]/np.maximum(al[...,None],1e-3),0); m=al>.004; print('radiance pct',np.percentile(rad[m],[1,50,99],axis=0).round(2)); CM=16.
k=np.ones((9,9)); base=cv2.blur(c[...,:3],(31,9)); wa=cv2.blur(al,(31,9)); fill=base/np.maximum(wa[...,None],1e-4); rad=np.where(m[...,None],rad,np.where(wa[...,None]>1e-4,fill,2.)); e=np.sqrt(np.clip(rad/CM,0,1)); 
Image.fromarray((cv2.resize(e,(4096,535),interpolation=cv2.INTER_AREA)*255+.5).astype(np.uint8)).save(B+'game/gdev/assets/tex/cloudc.avif',quality=60,subsampling='4:4:4',speed=5); Image.fromarray((np.clip(np.sqrt(al),0,1)*255+.5).astype(np.uint8)).save(B+'game/gdev/assets/tex/clouda.avif',quality=66,subsampling='4:0:0',speed=5); pk.meta['cloudmax']=CM
print('cloud files',[os.path.getsize(B+'game/gdev/assets/tex/'+x) for x in('cloudc.avif','clouda.avif')])
# --- far terrain: thinned in screen space (angles and log distance), so that ridges stay and hidden slopes go
D=np.load(W+'back_dump.npz'); V=D['BG_FarTerrain|V'].astype(float); T=D['BG_FarTerrain|T']; r=np.hypot(V[:,0],V[:,1]); az=np.arctan2(V[:,0],V[:,1]); el=np.arctan2(V[:,2]-2.,r); lr=np.log(r/1500.); rr=1+lr*.22; Q=np.c_[np.sin(az)*rr,np.cos(az)*rr,el*2.2]
NT=int(os.environ.get('FARTRIS','170000')); u,F=simplify(Q,T,NT,.01,tag='far'); o,F=order(Q[u],F); vv=V[u][o]
P3=np.c_[(az[u][o]/(2*np.pi)+.5),lr[u][o]/lr.max(),(np.arctan2(vv[:,2],r[u][o])/np.radians(12.)*.5+.5)]; print('polar range',P3.min(0),P3.max(0)); pk.quant('ft_pos',P3,16,lo=(0,0,0),hi=(1,1,1)); pk.meta['ft']=dict(lrmax=float(lr.max()),r0=1500.,el=12.,vmax=2528*2*np.pi/4096); pk.add('ft_idx',F.astype(np.uint32).reshape(-1,1)); print('far terrain',len(vv),len(F))
# --- valley floor (textured ground), then vertex coloured things
def grab(n): return D[n+'|V'].astype(float),D[n+'|T'].astype(np.int64),(D[n+'|C'] if n+'|C' in D else None),D[n+'|MI']
gv=[];gf=[];k=0
for n in ('BG_Ground','BG_BridgeRamps','BG_Bund'): v,t,_,_=grab(n); gv.append(v); gf.append(t+k); k+=len(v)
gv=np.concatenate(gv); gf=np.concatenate(gf); f=np.cross(gv[gf[:,1]]-gv[gf[:,0]],gv[gf[:,2]]-gv[gf[:,0]]); gf[f[:,2]<0]=gf[f[:,2]<0][:,::-1]; f[f[:,2]<0]*=-1; nn=np.zeros_like(gv); [np.add.at(nn,gf[:,j],f) for j in range(3)]; nn/=np.maximum(np.linalg.norm(nn,axis=1)[:,None],1e-9); o,F=order(gv,gf); pk.quant('bg_pos',gv[o],16); pk.add('bg_nrm',oct8(nn[o])); pk.add('bg_idx',F.astype(np.uint32).reshape(-1,1)); print('valley',len(o),len(F))
rng=np.random.default_rng(3); SV=[];SN=[];SC=[];SK=[]
enc=lambda c: np.round(np.sqrt(np.clip(c,0,1))*255).astype(np.uint8)
def add(v,t,c,mi,kind,flat=True):
    """unshared triangles with a face normal"""
    q=v[t]; n=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]); n/=np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-9); SV.append(q.reshape(-1,3)); SN.append(np.repeat(n,3,0)); SC.append(c.reshape(-1,3) if c.ndim==3 else np.repeat(c,3,0)); SK.append(np.full(len(q)*3,kind,np.uint8))
HARD={'BG_Buildings':1,'BG_CircuitWalls':1,'BG_OvalFence':1,'BG_Kerbs':1,'BG_PolesHuts':1,'BG_Bridge':1,'BG_PondEdge':1,'BG_HedgeCores':2,'BG_TreeBeltCores':2,'BG_Pond':3}
def cornercol(n,t,c):   # corner colours come in polygon-loop order; use the mean colour near each vertex instead
    return c
# corner colours: rebuild loop -> triangle map (all these meshes are quads or triangles stored in order)
E={}
for n in ('BG_Buildings','BG_CircuitWalls','BG_OvalFence','BG_Kerbs','BG_PolesHuts','BG_Bridge','BG_PondEdge','BG_HedgeCores','BG_TreeBeltCores','BG_HedgeLeaves','BG_TreeBelt','BG_BridgeShrubs','BG_BundTussock','BG_TussockExtra','BG_Pond'):
    v,t,c,mi=grab(n)
    if c is None: col=np.tile([.012,.070,.072],(len(t),1))
    else:
        nl=len(c); nt=len(t); 
        if nl==nt*3: col=c[:,:3].reshape(-1,3,3).mean(1)
        elif nl==nt*2: col=np.repeat(c[:,:3].reshape(-1,4,3).mean(1),2,0)
        elif nl==len(v): col=c[t[:,0],:3]      # one corner per point: mixed three-, four- and many-sided faces are no problem then (found by STRUCTURES)
        else: col=np.tile(c[:,:3].mean(0),(nt,1)); print('  mixed polygons in',n,nl,nt)
    if n in HARD: 
        kk=np.where(mi==2,4,np.where(mi==1,5,1)) if n=='BG_Buildings' else None; add(v,t,col,mi,HARD[n]); 
        if kk is not None: SK[-1]=np.repeat(kk,3).astype(np.uint8)
    else:
        quad=len(v)>=len(t)*1.9; m=2 if quad and len(v)==len(t)*2 else 1; N=len(t)//m; frac={'BG_HedgeLeaves':.17,'BG_TreeBelt':.17,'BG_BridgeShrubs':.10,'BG_BundTussock':.22,'BG_TussockExtra':.5}[n]; ctr=v[t[:,0]].reshape(N,m,3)[:,0] if m==2 else v[t].mean(1); dist=np.hypot(ctr[:,0],ctr[:,1]); p=np.clip(frac*np.clip(260/np.maximum(dist,60),.35,2.),0,1); keep=rng.random(N)<p; sc=1/np.sqrt(p[keep]); sc=np.minimum(sc,3.); q=v[t].reshape(N,m,3,3)[keep]; cc=q.mean((1,2),keepdims=True); q=cc+(q-cc)*sc[:,None,None,None]; cl=col.reshape(N,m,3)[keep]; vv=q.reshape(-1,3); add(vv,np.arange(len(vv)).reshape(-1,3),cl.reshape(-1,3),None,6 if 'Tussock' not in n else 7); print(n,'elements',N,'kept',int(keep.sum()),'quads' if m==2 else 'tris')
V=np.concatenate(SV); N=np.concatenate(SN); C=np.concatenate(SC); K=np.concatenate(SK); print('scenery tris',len(V)//3)
# weld identical corners (hard parts), order in space
key=np.c_[np.round(V*200).astype(np.int64),oct8(N).astype(np.int64),enc(C).astype(np.int64),K]; _,fi,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); T=inv.ravel().reshape(-1,3); V,N,C,K=V[fi],N[fi],C[fi],K[fi]; o,T=order(V,T); pk.quant('sc_pos',V[o],16); pk.add('sc_nrm',np.c_[oct8(N[o]).view(np.uint8)]); pk.add('sc_col',np.c_[enc(C[o]),K[o]]); pk.add('sc_idx',T.astype(np.uint32).reshape(-1,1)); print('scenery verts',len(o))
pk.save(B+'game/gdev/assets/far.bin')
