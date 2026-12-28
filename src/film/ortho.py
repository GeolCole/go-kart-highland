"""Straight-down map picture of the model. Covers x -84..96, y -104..104 (same frame as the printed plan)."""
import sys,os,bpy,math; B=os.environ.get('FILM_ROOT','/work/'); sys.path[:0]=[B+'scene',B+'scene/near',B+'py']; import stage as T, lookdev as K
a=dict(q.split('=',1) for q in sys.argv[1:]); s=float(a.get('ppm','4')); X0,X1,Y0,Y1=[float(v) for v in a.get('box','-84,96,-104,104').split(',')]
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; T.build(sc,('near','plants','struct','back')); K.setup_world(sc); w,h=int((X1-X0)*s),int((Y1-Y0)*s); K.setup_render(sc,w,h,int(a.get('spp','8')),threads=int(a.get('th','3'))); sc.cycles.use_light_tree=False
for m in bpy.data.materials: m.cycles.emission_sampling='NONE'
if a.get('fill','1')=='1':      # seen from straight above the clumps look like rings: lay them over a little and add a second, smaller one that covers the middle
    import numpy as np; P=np.load(B+'scene/near/plants_v2.npy'); q=P[(P[:,2]==0)&(P[:,3]>.01)]; q=q[(q[:,0]>X0-2)&(q[:,0]<X1+2)&(q[:,1]>Y0-2)&(q[:,1]<Y1+2)]; r=np.random.default_rng(8); n=len(q); F=bpy.data.collections['TUSSOCK']; k=len(F.objects); z=T.gz(q[:,0],q[:,1]); par=bpy.data.collections['PLANTS']
    for x in [x for x in bpy.data.objects if x.name.startswith('P_TUSSOCK')]: x.hide_render=True
    d=r.uniform(0,2*math.pi,n)
    for nm,sc_,ti,zz in (('A',1.,.30,0.),('B',.78,-.42,.10),('C',.5,.35,.24)): t=ti*r.uniform(.7,1.25,n); T.L.scatter('PT_'+nm,np.c_[q[:,:2],z+zz*q[:,3]],np.c_[t*np.cos(d),t*np.sin(d),r.uniform(0,6.28,n)],np.c_[[q[:,3]*sc_*r.uniform(.9,1.1,n) for _ in range(3)]].T,r.integers(0,k,n),F,par)
    print('tussocks filled',n)
el,az=math.radians(float(a.get('el','50'))),math.radians(float(a.get('az','318')))
for o in bpy.data.objects:
    if o.type=='LIGHT' and o.data.type=='SUN': o.rotation_euler=(math.pi/2-el,0,-az+math.pi) if False else (math.radians(90)-el,0,math.pi-az); o.data.energy*=float(a.get('sun','1')); o.data.color=(1.,.965,.90); print('sun',o.name,o.data.energy)
for n in sc.world.node_tree.nodes:
    if n.bl_idname=='ShaderNodeTexSky':
        for k,v in (('sun_elevation',el),('sun_rotation',az)):
            try: setattr(n,k,v)
            except Exception as e: print(k,e)
cd=bpy.data.cameras.new('o'); co=bpy.data.objects.new('o',cd); sc.collection.objects.link(co); cd.type='ORTHO'; cd.ortho_scale=max(X1-X0,Y1-Y0); co.location=((X0+X1)/2,(Y0+Y1)/2,150); cd.clip_end=400; sc.camera=co; sc.view_settings.exposure=float(a.get('ev','-.9'))
out=a['out']; os.makedirs(out,exist_ok=True); sc.render.image_settings.file_format='JPEG'; sc.render.image_settings.quality=95; sc.render.filepath=out+'/ortho.jpg'; bpy.ops.render.render(write_still=True); print('frame ortho',w,h)
