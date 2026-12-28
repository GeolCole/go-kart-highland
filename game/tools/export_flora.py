"""flora.blend -> work/fl_<SPECIES>.npz : triangles, material index and albedo per vertex of every variant. One species at a time to keep memory small.
usage: export_flora.py [SPECIES...]"""
import bpy,sys,time,json,numpy as np; B='/work/'; O=B+'game/work/'; t0=time.time()
SP=sys.argv[1:] or ['TUSSOCK','SHRUB_LOW','SHRUB_DARK','SHRUB_YELLOW','WEED','FLAX','STONE','BOULDER','CONIFER_SMALL','BROADLEAF_SMALL','GUM','PINE','CABBAGE','JUNIPER_LOW','LAWN']
base=lambda n:n.rsplit('.',1)[0] if n[-4:-3]=='.' and n[-3:].isdigit() else n
s2l=lambda c: np.where(c<=.04045,c/12.92,((np.maximum(c,0)+.055)/1.055)**2.4)
for sp in SP:
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
    with bpy.data.libraries.load(B+'scene/assets/flora.blend',link=False) as (a,b): b.collections=[c for c in a.collections if c==sp]
    col=b.collections[0]; sc.collection.children.link(col); bpy.context.view_layer.update(); obs=sorted([o for o in col.objects if o.type=='MESH'],key=lambda o:o.name); sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=1; sc.render.threads_mode='FIXED'; sc.render.threads=2; sc.cycles.use_denoising=False
    used={m for o in obs for m in o.data.materials if m}; info={}
    def bcsock(m):
        N=m.node_tree.nodes; p=[n for n in N if n.type=='BSDF_PRINCIPLED'] or [n for n in N if n.type=='BSDF_DIFFUSE']; return (p[0].inputs['Base Color'] if p[0].type=='BSDF_PRINCIPLED' else p[0].inputs['Color']) if p else None
    need=[]
    for m in used:
        N=m.node_tree.nodes; hasc=any(n.type=='ATTRIBUTE' and n.attribute_name=='Col' for n in N); g=N.get('GAIN'); mix=[n.inputs[0].default_value for n in N if n.type=='MIX_SHADER' and not n.inputs[0].is_linked]; gain=[tuple(n.inputs[1].default_value) for n in N if n.type=='VECT_MATH' and n.operation=='MULTIPLY' and not n.inputs[1].is_linked]; info[base(m.name)]=dict(col=hasc,gain=g.inputs['Scale'].default_value if g else 1.,trans=mix[:1],tgain=gain[:1],rough=[n.inputs['Roughness'].default_value for n in N if 'Roughness' in n.inputs and n.type in('BSDF_PRINCIPLED','BSDF_GLOSSY')][:1])
        if not hasc or sp in('FLAX','CABBAGE','BOULDER'): need.append(m)
        nt=m.node_tree; out=[n for n in N if n.type=='OUTPUT_MATERIAL'][0]; e=N.new('ShaderNodeEmission'); s=bcsock(m)
        if s is not None:
            if s.is_linked: nt.links.new(s.links[0].from_socket,e.inputs[0])
            else: e.inputs[0].default_value=tuple(s.default_value)
        for l in list(out.inputs['Surface'].links): nt.links.remove(l)
        nt.links.new(e.outputs[0],out.inputs['Surface']); m.cycles.emission_sampling='NONE'
    D={}; meta=[]
    if need:
        for o in obs: ca=o.data.color_attributes.new('bk','FLOAT_COLOR','POINT'); o.data.color_attributes.active_color=ca; o.select_set(True)
        bpy.context.view_layer.objects.active=obs[0]; sc.render.bake.target='VERTEX_COLORS'; sc.render.bake.use_clear=False; bpy.ops.object.bake(type='EMIT',target='VERTEX_COLORS')
    for o in obs:
        me=o.data; me.calc_loop_triangles(); nv=len(me.vertices); V=np.empty(nv*3,'f4'); me.vertices.foreach_get('co',V); nt_=len(me.loop_triangles); T=np.empty(nt_*3,'i4'); me.loop_triangles.foreach_get('vertices',T); MI=np.empty(nt_,'i4'); me.loop_triangles.foreach_get('material_index',MI); C=np.zeros((nv,3),'f4'); mats=[base(m.name) if m else '' for m in me.materials]
        a=me.color_attributes.get('Col'); 
        if a is not None:
            LV=np.empty(len(me.loops),'i4'); me.loops.foreach_get('vertex_index',LV)
            if a.domain=='CORNER': q=np.empty(len(LV)*4,'f4'); a.data.foreach_get('color',q); C[LV]=q.reshape(-1,4)[:,:3]
            else: q=np.empty(nv*4,'f4'); a.data.foreach_get('color',q); C=q.reshape(-1,4)[:,:3].copy()
        if need:
            q=np.empty(nv*4,'f4'); me.color_attributes['bk'].data.foreach_get('color',q); q=q.reshape(-1,4)[:,:3]; nm={base(m.name) for m in need}; bad=np.array([m in nm for m in mats]); vm=np.zeros(nv,bool); vm[T.reshape(-1,3)[bad[MI]].ravel()]=True; C[vm]=q[vm]
        i=len(meta); D[f'{i}|V']=V.reshape(-1,3); D[f'{i}|T']=T.reshape(-1,3); D[f'{i}|M']=MI.astype('u1'); D[f'{i}|C']=C; meta.append(dict(name=o.name,mats=mats,tris=nt_))
    D['meta']=np.array(json.dumps(dict(objs=meta,mats=info))); np.savez(O+f'fl_{sp}.npz',**D); print(sp,[(m['name'],m['tris']) for m in meta],info,'%.0f s'%(time.time()-t0),flush=True)
