"""Assemble the film set. build(scene, parts) loads near field, plants, structures, backdrop; place_kart() adds kart + driver."""
import bpy, sys, os, numpy as np, math, time
B='/work/'; S=B+'scene/'; sys.path[:0]=[S,S+'near',B+'py']
import nlib as L, lookdev as K
A=S+'assets/'
def pick(*n): return next(A+x for x in n if os.path.exists(A+x))
SP=['TUSSOCK','SHRUB_LOW','SHRUB_DARK','SHRUB_YELLOW','WEED','FLAX','STONE','BOULDER','CONIFER_SMALL','BROADLEAF_SMALL','GUM','PINE','CABBAGE','JUNIPER_LOW','CEDAR','LAWN']
# which variants the aerial-based planting may use (0-based); the rest are placed by hand
ALLOW={'SHRUB_DARK':(0,2,3,4),'SHRUB_LOW':(0,1,2,3,4),'FLAX':(0,1,2),'BROADLEAF_SMALL':(0,1,3)}; BIG={'SHRUB_DARK':(3,4,5,6)}
_G=np.load(S+'near/gheight.npy')
def gz(x,y):
    u=np.clip((np.asarray(x,float)+125)/.3,0,_G.shape[1]-1.001); v=np.clip((np.asarray(y,float)+118)/.3,0,_G.shape[0]-1.001); i=u.astype(int); j=v.astype(int); a=u-i; b=v-j; return (_G[j,i]*(1-a)+_G[j,i+1]*a)*(1-b)+(_G[j+1,i]*(1-a)+_G[j+1,i+1]*a)*b
def link(scene,colls):
    for c in colls: scene.collection.children.link(c)
def build(scene,parts=('near','plants','struct','back'),cull=None,lawn=True):
    t=time.time(); out={}
    if 'near' in parts: C=L.append_colls(S+'near/near.blend',['NEAR']); link(scene,C.values()); out.update(C)
    if 'plants' in parts:
        P=np.load(S+'near/plants_v2.npy'); names=[SP[i] for i in np.unique(P[:,2]).astype(int)]; F=L.append_colls(pick('flora.blend','flora_v0.blend'),names); rng=np.random.default_rng(3); col=bpy.data.collections.new('PLANTS'); scene.collection.children.link(col)
        for nm in names:
            q=P[P[:,2]==SP.index(nm)]
            if cull is not None: q=q[cull(q[:,0],q[:,1],nm)]
            if not len(q) or nm not in F: continue
            n=len(q); k=len(F[nm].objects); al=[v for v in ALLOW.get(nm,range(k)) if v<k] or list(range(k)); vi=np.where(q[:,5]>=0,q[:,5],rng.choice(al,n)).astype(int)%k; big=np.isin(vi,BIG.get(nm,())) & (q[:,5]<0); q=q.copy(); q[:,3]*=np.where(big,.58,1.); wx=1.22 if nm=='GUM' else 1.; z=gz(q[:,0],q[:,1])-(.02 if nm not in ('STONE','BOULDER') else .0); tilt=rng.normal(0,.05 if nm not in ('STONE','BOULDER','GUM','PINE') else (.5 if nm=='STONE' else .02),(n,2)); L.scatter('P_'+nm,np.c_[q[:,:2],z],np.c_[tilt,q[:,4]],np.c_[q[:,3]*wx*rng.uniform(.93,1.07,n),q[:,3]*wx*rng.uniform(.93,1.07,n),q[:,3]*rng.uniform(.9,1.1,n)],vi,F[nm],col)
        if lawn and os.path.exists(S+'near/lawn.npy'):
            F2=L.append_colls(pick('flora.blend','flora_v0.blend'),['LAWN'])['LAWN']; q=np.load(S+'near/lawn.npy'); q=q[cull(q[:,0],q[:,1],'LAWN')] if cull is not None else q; n=len(q); L.scatter('P_LAWN',np.c_[q[:,:2],gz(q[:,0],q[:,1])-.004],np.c_[q[:,3:5],q[:,2]],np.c_[q[:,6],q[:,6],q[:,6]*q[:,5]],q[:,7].astype(int),F2,col)
    if 'struct' in parts: C=L.append_colls(pick('structures.blend','structures_v0.blend'),['STRUCTURES']); link(scene,[C['STRUCTURES']])
    if 'back' in parts:
        with bpy.data.libraries.load(pick('backdrop.blend','backdrop_v0.blend'),link=False) as (a,b): nm=[c for c in a.collections if c.startswith('BACK')] or list(a.collections)[:1]; b.collections=nm; print('backdrop collections',list(a.collections),'worlds',list(a.worlds)); b.worlds=list(a.worlds)
        link(scene,[c for c in b.collections if c is not None][:1]); out['worlds']=b.worlds
    print('stage built in %.1f s'%(time.time()-t)); return out
def cam(scene,loc,yaw,pitch=0.,lens=28.,roll=0.,name='cam'):
    """yaw: compass-free maths angle (radians, from +X anticlockwise); pitch up positive"""
    cd=bpy.data.cameras.new(name); co=bpy.data.objects.new(name,cd); scene.collection.objects.link(co); co.location=loc; co.rotation_mode='XYZ'; from mathutils import Matrix
    co.matrix_world=Matrix.Translation(loc)@Matrix.Rotation(yaw-math.pi/2,4,'Z')@Matrix.Rotation(math.pi/2+pitch,4,'X')@Matrix.Rotation(roll,4,'Z'); cd.lens=lens; cd.clip_end=60000; cd.clip_start=.03; scene.camera=co; return co
