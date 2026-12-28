"""Render the podium film of the game. usage: render_podium.py frames=0-269[:step] w= h= spp= out= fmt=exr|jpg [people=0|1] [blur=.5] [ev=]"""
import sys,bpy,math,time,os,json,numpy as np; B=os.environ.get('FILM_ROOT','/work/'); sys.path[:0]=[B+'scene',B+'scene/near',B+'scene/kart',B+'scene/structures',B+'py']
import stage as T, lookdev as K; from mathutils import Matrix
a=dict(q.split('=',1) for q in sys.argv[1:])
def frames(q):
    o=[]
    for p in q.split(','):
        if '-' in p: r,st=(p.split(':')+['1'])[:2]; x,y=r.split('-'); o+=list(range(int(x),int(y)+1,int(st)))
        else: o.append(int(p))
    return o
F=frames(a['frames']); bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; sc.render.fps=30; t0=time.time(); parts=a.get('parts','near,plants,struct,back').split(','); O=T.build(sc,parts)
if 'back' in parts and os.path.exists(B+'scene/backdrop/tex/sky_clouds.exr'):
    sys.path.insert(0,B+'scene/backdrop'); import sky; sky.setup_sky(sc)
else: K.setup_world(sc)
K.setup_render(sc,int(a.get('w',960)),int(a.get('h',540)),int(a.get('spp',12)),threads=int(a.get('th',3))); sc.view_settings.exposure=float(a.get('ev',-1.3)); sc.cycles.use_light_tree=False
P=json.load(open(B+'scene/assets/podium_place.json')); root_m=Matrix(P['root_matrix'])
with bpy.data.libraries.load(B+'scene/assets/podium.blend',link=False) as (s_,d_): d_.collections=[P.get('collection','PODIUM')]
sc.collection.children.link(d_.collections[0]); root=bpy.data.objects[P['root']]; root.matrix_world=root_m; bpy.context.view_layer.update()
import podium_anim as PA, podium_karts as PK; PK.place(sc,root_m)
PP=None
if a.get('people','1')=='1' and os.path.exists(B+'scene/kart/podium_people.py'): import podium_people as PP; PP.load(sc,root_m); [setattr(o_,'hide_render',True) for o_ in bpy.data.objects if o_.name in getattr(PP,'HIDE',())]
for m_ in bpy.data.materials: m_.cycles.emission_sampling='NONE'
co=T.cam(sc,(0,0,2),0.); cd=co.data; cd.lens=P['camera']['lens_mm']; cd.sensor_width=P['camera']['sensor_mm']; co.rotation_mode='QUATERNION'; blur=float(a.get('blur','.5')); sc.render.use_motion_blur=blur>0; sc.render.motion_blur_shutter=blur; sc.render.motion_blur_position='CENTER'
MW=P['camera']['matrix_world']; n=len(MW); qp=None
for f in sorted({x for f in F for x in (f-1,f,f+1) if 0<=x<n}):
    m=Matrix(MW[f]); q=m.to_quaternion()
    if qp is not None and q.dot(qp)<0: q.negate()
    qp=q; co.location=m.to_translation(); co.rotation_quaternion=q; co.keyframe_insert('location',frame=f); co.keyframe_insert('rotation_quaternion',frame=f)
print('posed %d frames, set built in %.1f s'%(len(F),time.time()-t0),flush=True); out=a.get('out',B+'film/prev'); os.makedirs(out,exist_ok=True)
FMT=a.get('fmt','jpg'); IS=sc.render.image_settings
if FMT=='exr':      # same layers as the lap film, so that the same encoder and grade work
    for n_,t_ in (('LINE','COLOR'),('LINEA','VALUE')):
        v_=sc.view_layers[0].aovs.add(); v_.name=n_; v_.type=t_
    sc.view_layers[0].update_render_passes(); g_=bpy.data.node_groups.new('comp','CompositorNodeTree'); sc.compositing_node_group=g_; rl=g_.nodes.new('CompositorNodeRLayers'); fo=g_.nodes.new('CompositorNodeOutputFile')
    fo.format.media_type='MULTI_LAYER_IMAGE'; fo.format.file_format='OPEN_EXR_MULTILAYER'; fo.format.color_depth='16'; fo.format.exr_codec='DWAA'; fo.directory=os.path.abspath(out); fo.file_name='#####'; fo.save_as_render=False
    for t_,n_,o_ in (('RGBA','Combined','Image'),('RGBA','LINE','LINE'),('FLOAT','LINEA','LINEA')): fo.file_output_items.new(t_,n_); g_.links.new(rl.outputs[o_],fo.inputs[n_])
    sc.render.use_compositing=True; sc.render.compositor_device='CPU'; sc.render.compositor_denoise_device='CPU'
else: IS.file_format='JPEG' if FMT=='jpg' else 'PNG'; IS.quality=95
mt=bpy.data.materials.get('CONCRETE'); SK=mt.node_tree.nodes.get('SK') if mt else None
if SK is not None: SK.outputs[0].default_value=float(a.get('sk','300'))      # no racing line in this film
for f in F:
    p=f"{out}/{f:05d}.{FMT}"
    if os.path.exists(p) and a.get('skip','0')=='1': continue
    t=time.time(); sc.frame_set(f); PA.set_frame(f)
    if PP is not None and hasattr(PP,'set_frame'): PP.set_frame(f)
    bpy.context.view_layer.update(); sc.cycles.seed=f; sc.render.filepath=p; bpy.ops.render.render(write_still=FMT!='exr'); print('frame',f,'t %.2f'%(f/30),'%.1f s'%(time.time()-t),flush=True)
