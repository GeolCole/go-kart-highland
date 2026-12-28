"""render_lap.py plus: far=<blend> thicker, fewer grass blades for wide shots; crop=x0,y0,x1,y1 only a part (tests). usage: render_lap2.py frames=0-10[:step] | list, w,h,spp,out,parts,blur"""
import sys,bpy,math,time,os,numpy as np; B=os.environ.get('FILM_ROOT','/work/'); sys.path[:0]=[B+'scene',B+'scene/near',B+'scene/kart',B+'py']
import stage as T, lookdev as K, importlib; from mathutils import Matrix
a=dict(q.split('=',1) for q in sys.argv[1:]); KR=importlib.import_module(a.get('rig','kart_rig')); M=np.load(a.get('motion',B+'film/lapfilm.npz')); n=len(M['t'])
def zoom(f,k,a0=8,a1=108):      # 1/k of the old picture at the start, all of it from a1 on
    t_=min(1.,max(0.,(f-a0)/(a1-a0))); e_=t_*t_*t_*(t_*(6*t_-15)+10); return k**(1-e_)
def frames(q):
    o=[]
    for p in q.split(','):
        if '-' in p: r,st=(p.split(':')+['1'])[:2]; x,y=r.split('-'); o+=list(range(int(x),int(y)+1,int(st)))
        else: o.append(int(p))
    return o
F=frames(a['frames']); bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; sc.render.fps=30; O=T.build(sc,a.get('parts','near,plants,struct,back').split(','));
def swap_far(path):      # same plants, same places; blades wide enough to survive one pixel
    with bpy.data.libraries.load(path,link=False) as (x_,y_): y_.meshes=[m_ for m_ in x_.meshes if m_.startswith('TUSSOCK')]
    new_={m_.name.split('.')[0]:m_ for m_ in y_.meshes}; old_={}
    for o_ in bpy.data.objects:
        k_=o_.name.split('.')[0]
        if o_.type=='MESH' and k_ in new_ and o_.data is not new_[k_]:
            old_[k_]=o_.data
            for i_,mt_ in enumerate(o_.data.materials):
                if i_<len(new_[k_].materials): new_[k_].materials[i_]=mt_
            o_.data=new_[k_]
    print('far grass',sorted(old_)); return old_
if a.get('far'): swap_far(a['far'])
if a.get('fix','0')=='1': sys.path.insert(0,B+'film'); import castrol_fix; castrol_fix.apply(B+'film/hud/lib/LiberationSans-Bold.ttf')
if 'back' in a.get('parts','near,plants,struct,back') and a.get('sky','1')=='1' and os.path.exists(B+'scene/backdrop/tex/sky_clouds.exr'):
    sys.path.insert(0,B+'scene/backdrop'); import sky; sky.setup_sky(sc)
else: K.setup_world(sc)
K.setup_render(sc,int(a.get('w',960)),int(a.get('h',540)),int(a.get('spp',12)),threads=int(a.get('th',3))); sc.view_settings.exposure=float(a.get('ev',-.45)); cy=sc.cycles
if a.get('db'): cy.diffuse_bounces=int(a['db'])
if a.get('mb'): cy.max_bounces=int(a['mb'])
if a.get('gb'): cy.glossy_bounces=int(a['gb'])
if a.get('ao'): cy.use_fast_gi=True; cy.fast_gi_method='REPLACE'; cy.ao_bounces_render=int(a['ao']); sc.world.light_settings.distance=8.; sc.world.light_settings.ao_factor=1.
if a.get('dq'): cy.denoising_quality=a['dq']; cy.denoising_prefilter=a.get('dp','FAST')
cy.use_light_tree=a.get('lt','0')=='1'
for m_ in bpy.data.materials: m_.cycles.emission_sampling='NONE'      # only sun and sky light the set
if a.get('ad'): cy.use_adaptive_sampling=True; cy.adaptive_threshold=float(a['ad']); cy.adaptive_min_samples=int(a.get('amin','8'))
rig=KR.load_kart(sc,path=a.get('kart') or None)
from plandata import L as _L; co=T.cam(sc,(0,0,2),0.); cd=co.data; co.rotation_mode='QUATERNION'; blur=float(a.get('blur','.5')); sc.render.use_motion_blur=blur>0; sc.render.motion_blur_shutter=blur; sc.render.motion_blur_position='CENTER'
if a.get('dof','0')=='1': cd.dof.use_dof=True; cd.dof.aperture_fstop=float(a.get('fstop',2.8))
EYE=a.get('view')=='eye'
if EYE:
    if hasattr(KR,'hide_for_eye'): KR.hide_for_eye(rig,True)
    else:
        for o_ in rig['ob'].values():
            if any(k_ in o_.name.lower() for k_ in ('helmet','visor','drv_head','neck','chin','balaclava')): o_.visible_camera=False
    cd.clip_start=.02
import inspect; BODY=[k_ for k_ in ('lift_r','lift_l','torso_pitch','torso_roll','head_pitch','head_roll') if k_ in M and k_ in inspect.signature(KR.pose).parameters]; print('body channels',BODY)      # human movement, if the kart file knows it
SUB=float(a.get('sub','0'))      # sub=.5: the picture half way to the next frame, for the 60 frame version
need=sorted({x for f in F for x in ((f-1,f,f+1,f+2) if SUB>0 else (f-1,f,f+1) if blur>0 else (f,)) if 0<=x<n}); qp=None; t0=time.time()
for f in need:
    g=lambda k: float(M[k][f]); KR.pose(rig,g('x'),g('y'),g('yaw'),g('steer'),g('roll_f'),g('roll_r'),g('body_roll'),g('body_pitch'),g('head_yaw'),g('ft_r') if 'ft_r' in M else g('thr'),g('ft_l') if 'ft_l' in M else g('brk'),g('lean'),z=g('z'),frame=f,whip=(g('wl'),g('wt')),sw=g('sw'),**{k_:g(k_) for k_ in BODY})
    q=Matrix(M['R'][f].tolist()).to_quaternion(); 
    if qp is not None and q.dot(qp)<0: q.negate()
    qp=q; co.location=M['C'][f]; co.rotation_quaternion=q; cd.lens=g('lens'); co.keyframe_insert('location',frame=f); co.keyframe_insert('rotation_quaternion',frame=f); cd.keyframe_insert('lens',frame=f)
    if a.get('open'): k_=zoom(f,float(a['open'])); cd.lens=g('lens')*k_; cd.shift_x=(k_-1)/2; cd.shift_y=(k_-1)/2*9/16; [cd.keyframe_insert(c_,frame=f) for c_ in ('lens','shift_x','shift_y')]
    if cd.dof.use_dof: cd.dof.focus_distance=g('focus'); cd.dof.keyframe_insert('focus_distance',frame=f)
if a.get('crop'): c_=[float(v_) for v_ in a['crop'].split(',')]; W_,H_=sc.render.resolution_x,sc.render.resolution_y; sc.render.use_border=True; sc.render.use_crop_to_border=True; sc.render.border_min_x=c_[0]/W_; sc.render.border_max_x=c_[2]/W_; sc.render.border_min_y=1-c_[3]/H_; sc.render.border_max_y=1-c_[1]/H_
fl=float(a.get('fill','0'))
if fl>0:      # soft fill for the shaded side of the kart only (like a reflector board on a car shoot); touches nothing else
    ld=bpy.data.lights.new('fill','AREA'); lo=bpy.data.objects.new('fill',ld); sc.collection.objects.link(lo); ld.shape='DISK'; ld.size=2.4; ld.energy=fl; ld.color=(1.,.93,.84); lo.parent=co; lo.visible_glossy=False; lo.visible_camera=False
    try: ld.use_shadow=False
    except Exception: pass
    lo.location,lo.rotation_euler=((-.5,.9,.3),(math.radians(-12),0,0)) if not EYE else ((0,.55,.10),(math.radians(-50),0,0))
    rc=bpy.data.collections.new('fill_recv'); [rc.objects.link(o_) for o_ in rig['ob'].values() if o_.type in ('MESH','CURVE')]; lo.light_linking.receiver_collection=rc
mt=bpy.data.materials.get('CONCRETE'); SK=mt.node_tree.nodes.get('SK') if mt else None
print('posed',len(need),'frames in %.1f s'%(time.time()-t0),flush=True); out=a.get('out',B+'film/prev'); os.makedirs(out,exist_ok=True)
FMT=a.get('fmt','jpg'); IS=sc.render.image_settings
if FMT=='exr':
    for n_,t_ in (('LINE','COLOR'),('LINEA','VALUE')):
        v_=sc.view_layers[0].aovs.add(); v_.name=n_; v_.type=t_
    sc.view_layers[0].update_render_passes(); g_=bpy.data.node_groups.new('comp','CompositorNodeTree'); sc.compositing_node_group=g_; rl=g_.nodes.new('CompositorNodeRLayers'); fo=g_.nodes.new('CompositorNodeOutputFile')
    fo.format.media_type='MULTI_LAYER_IMAGE'; fo.format.file_format='OPEN_EXR_MULTILAYER'; fo.format.color_depth='16'; fo.format.exr_codec='DWAA'; fo.directory=os.path.abspath(out); fo.file_name='#####'; fo.save_as_render=False
    for t_,n_,o_ in (('RGBA','Combined','Image'),('RGBA','LINE','LINE'),('FLOAT','LINEA','LINEA')): fo.file_output_items.new(t_,n_); g_.links.new(rl.outputs[o_],fo.inputs[n_])
    sc.render.use_compositing=True; sc.render.compositor_device='CPU'; sc.render.compositor_denoise_device='CPU'
else: IS.file_format='JPEG' if FMT=='jpg' else 'PNG'; IS.quality=95
for f in F:
    p=f"{out}/{f:05d}.{FMT}"
    if os.path.exists(p) and a.get('skip','0')=='1': continue
    t=time.time()
    if SK is not None: s0=float(M['s'][f]); s1=float(M['s'][min(f+1,n-1)]); SK.outputs[0].default_value=(s0+SUB*((s1-s0+_L/2)%_L-_L/2))%_L
    sc.frame_set(f,subframe=SUB); sc.cycles.seed=f+(50000 if SUB else 0); sc.render.filepath=p; bpy.ops.render.render(write_still=FMT!='exr'); print('frame',f,'t %.2f'%M['t'][f],'%.1f s'%(time.time()-t),flush=True)
