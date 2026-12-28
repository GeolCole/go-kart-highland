"""Light maps of the ground, straight down, with every plant, tree, tyre and building casting its real shadow but invisible to the camera.
usage: bake_ground.py mode=sun|amb box=x0,x1,y0,y1 ppm=45 spp=32 out=dir tile=2048"""
import sys,bpy,math,time,os,numpy as np; B='/work/'; sys.path[:0]=[B+'scene',B+'scene/near',B+'py',B+'scene/backdrop']
import stage as T, lookdev as K
a=dict(q.split('=',1) for q in sys.argv[1:]); X0,X1,Y0,Y1=[float(v) for v in a.get('box','-66,84,-90,82').split(',')]
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; T.build(sc,('near','plants','struct','back')); w=K.setup_world(sc); K.setup_render(sc,64,64,8,threads=int(a.get('th','2')),denoise=False)
for m in bpy.data.materials: m.cycles.emission_sampling='NONE'
sky=[n for n in w.node_tree.nodes if n.bl_idname=='ShaderNodeTexSky'][0]; sky.sun_disc=False; bg=[n for n in w.node_tree.nodes if n.bl_idname=='ShaderNodeBackground'][0]
az,el=math.radians(254),math.radians(17); ld=bpy.data.lights.new('SUNL','SUN'); ld.angle=math.radians(.545); lo=bpy.data.objects.new('SUNL',ld); sc.collection.objects.link(lo); lo.rotation_euler=(math.pi/2-el,0,math.pi-az)
from mathutils import Vector; d=lo.matrix_basis.to_3x3()@Vector((0,0,1)); print('sun dir',[round(x,4) for x in d],'want',[round(math.sin(az)*math.cos(el),4),round(math.cos(az)*math.cos(el),4),round(math.sin(el),4)])
for o in bpy.data.objects:
    if o.name.startswith('P_LAWN'): o.hide_render=True
REC=('CONCRETE_TRACK','ASPHALT_STRIP','PAD_','GROUND_NEAR','BG_Ground','BG_BridgeRamps','BG_Bund','BG_FarTerrain'); rec=[o for o in bpy.data.objects if o.name.startswith(REC) and o.type=='MESH' and not o.name.startswith('BG_BundT')]; print('receivers',[o.name for o in rec])
wm=bpy.data.materials.new('WHITE'); wm.use_nodes=True; nt=wm.node_tree; nt.nodes.clear(); df=nt.nodes.new('ShaderNodeBsdfDiffuse'); df.inputs[0].default_value=(1,1,1,1); df.inputs[1].default_value=0; nn=nt.nodes.new('ShaderNodeCombineXYZ'); nn.inputs[2].default_value=1.; nt.links.new(nn.outputs[0],df.inputs['Normal']); ou=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(df.outputs[0],ou.inputs[0])
for o in bpy.data.objects:
    if o.type in('MESH','CURVE','EMPTY') and o not in rec: o.visible_camera=False
cy=sc.cycles; mode=a.get('mode','sun')
if mode=='sun':
    bg.inputs['Strength'].default_value=0.; ld.energy=math.pi/math.sin(el); cy.max_bounces=0; cy.diffuse_bounces=0; cy.use_adaptive_sampling=True; cy.adaptive_threshold=float(a.get('ad','.03')); cy.adaptive_min_samples=5; cy.samples=int(a.get('spp','32')); cy.use_light_tree=False
    for o in rec: o.data.materials.clear(); o.data.materials.append(wm)
else:
    cal=np.load(B+'game/work/calib.npy')[0]; e=float(cal.max()); ld.energy=math.pi*e; ld.color=(cal/e).tolist(); cy.samples=int(a.get('spp','32')); cy.diffuse_bounces=3; cy.max_bounces=4; cy.glossy_bounces=1; cy.use_denoising=True; cy.denoiser='OPENIMAGEDENOISE'; cy.denoising_input_passes='RGB'; cy.denoising_quality='BALANCED'; cy.use_light_tree=False
    # camera sees white copies that take sky and bounce light only; the real ground stays for the bounces
    RC=bpy.data.collections.new('REC'); sc.collection.children.link(RC); EX=bpy.data.collections.new('NOSUN')
    for o in rec:
        c=o.copy(); c.data=o.data.copy(); c.data.materials.clear(); c.data.materials.append(wm); c.location.z+=.003; RC.objects.link(c); c.visible_camera=True; c.visible_diffuse=c.visible_glossy=c.visible_shadow=c.visible_transmission=False; o.visible_camera=False; EX.objects.link(c)
    lo.light_linking.receiver_collection=EX
    for q in EX.collection_objects: q.light_linking.link_state='EXCLUDE'
cd=bpy.data.cameras.new('o'); co=bpy.data.objects.new('o',cd); sc.collection.objects.link(co); cd.type='ORTHO'; cd.clip_end=400; sc.camera=co
P=float(a.get('ppm','45')); W,H=int(round((X1-X0)*P)),int(round((Y1-Y0)*P)); TL=int(a.get('tile','2048')); out=np.zeros((H,W) if mode=='sun' else (H,W,3),np.uint8 if mode=='sun' else np.float32); O=a.get('out',B+'game/work'); r=sc.render; r.image_settings.file_format='OPEN_EXR'; r.image_settings.color_depth='16'; r.use_persistent_data=True; t0=time.time(); pad=0 if mode=='sun' else 0
for j in range(0,H,TL):
    for i in range(0,W,TL):
        w_,h_=min(TL,W-i),min(TL,H-j); r.resolution_x,r.resolution_y=w_,h_; cd.ortho_scale=max(w_,h_)/P; co.location=(X0+(i+w_/2)/P,Y1-(j+h_/2)/P,150); r.filepath=O+'/_t.exr'; bpy.ops.render.render(write_still=True)
        im=bpy.data.images.load(O+'/_t.exr',check_existing=False); q=np.empty(w_*h_*im.channels,np.float32); im.pixels.foreach_get(q); q=q.reshape(h_,w_,-1)[::-1,:,:3]; bpy.data.images.remove(im)
        if mode=='sun': out[j:j+h_,i:i+w_]=(np.clip(q[...,1],0,1)*255+.5).astype(np.uint8)
        else: out[j:j+h_,i:i+w_]=q
        print('tile',i,j,w_,h_,'%.0f s'%(time.time()-t0),flush=True); np.save(O+f'/gl_{mode}{a.get("tag","")}.npy',out)
np.save(O+f'/gl_{mode}{a.get("tag","")}.npy',out); print('done',out.shape)
