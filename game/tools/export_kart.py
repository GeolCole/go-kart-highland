"""kart.blend -> work/kart_raw.npz : every part thinned, with baked colour / roughness / metal / occlusion per vertex, and the arm poses for every wheel angle.
usage: export_kart.py [kart.blend]"""
import bpy,sys,math,time,numpy as np; from mathutils import Vector; from mathutils.bvhtree import BVHTree
B='/work/'; O=B+'game/work/'; P=sys.argv[1] if len(sys.argv)>1 else B+'scene/assets/kart.blend'; t0=time.time()
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
with bpy.data.libraries.load(P,link=False) as (a,b): b.collections=['KART']
col=b.collections[0]; sc.collection.children.link(col); bpy.context.view_layer.update(); obs=[o for o in col.all_objects if o.type=='MESH']
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=1; sc.render.threads_mode='FIXED'; sc.render.threads=2; sc.cycles.use_denoising=False; sc.cycles.use_adaptive_sampling=False
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); w.light_settings.distance=.6
FIX={'visor':((.010,.011,.013),.06,0.,1.),'flag_orange':((.80,.16,.03),.75,0.,0.)}
def wire(m,mode):
    nt=m.node_tree; N=nt.nodes; out=[n for n in N if n.bl_idname=='ShaderNodeOutputMaterial'][0]; pb=[n for n in N if n.bl_idname=='ShaderNodeBsdfPrincipled']; e=N.get('BK') or N.new('ShaderNodeEmission'); e.name='BK'
    def src(sock,dst):
        if sock.is_linked: nt.links.new(sock.links[0].from_socket,dst)
        else: v=sock.default_value; dst.default_value=v if not hasattr(v,'__len__') else tuple(v)
    for l in list(e.inputs[0].links): nt.links.remove(l)
    if m.name.split('.')[0] in FIX or not pb:
        c,r,me,co=FIX.get(m.name.split('.')[0],((.1,.1,.1),.6,0.,0.)); e.inputs[0].default_value=(*c,1) if mode=='col' else (r,me,co,1)
    elif mode=='col': src(pb[0].inputs['Base Color'],e.inputs[0])
    else:
        cc=N.get('BKC') or N.new('ShaderNodeCombineColor'); cc.name='BKC'
        for i,k in enumerate(('Roughness','Metallic','Coat Weight')): src(pb[0].inputs[k],cc.inputs[i])
        nt.links.new(cc.outputs[0],e.inputs[0])
    for l in list(out.inputs['Surface'].links): nt.links.remove(l)
    nt.links.new(e.outputs[0],out.inputs['Surface']); m.cycles.emission_sampling='NONE'
def bake(kind,name):
    for o in obs:
        me=o.data; ca=me.color_attributes.get(name) or me.color_attributes.new(name,'FLOAT_COLOR','POINT'); me.color_attributes.active_color=ca; o.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]; sc.render.bake.target='VERTEX_COLORS'; sc.render.bake.use_clear=False; bpy.ops.object.bake(type=kind,target='VERTEX_COLORS'); print('baked',name,'%.0f s'%(time.time()-t0),flush=True)
for o in obs: o.hide_render=False
for m in bpy.data.materials: wire(m,'col')
bake('EMIT','bcol')
for m in bpy.data.materials: wire(m,'par')
bake('EMIT','bpar'); sc.cycles.samples=48; bake('AO','bao')
def vcol(me,name): ca=me.color_attributes[name]; q=np.empty(len(me.vertices)*4,np.float32); ca.data.foreach_get('color',q); return q.reshape(-1,4)[:,:3]
RAT={'kart_tubes':.42,'kart_body':.50,'kart_decals':.5,'kart_shroud':.55,'kart_engine':.45,'kart_frame':.55,'kart_seat':.35,'kart_swheel':.9,'kart_wheel_FL':.55,'kart_wheel_FR':.55,'kart_rear':.42,'drv_trousers':.26,'drv_shoe_L':.30,'drv_shoe_R':.30,'drv_helmet':.36,'drv_visor':.4,'drv_face':.4,'drv_glasses':.5,'drv_top':.36,'drv_hands':1.,'kart_pad':.6,'kart_misc':.6,'kart_whip':.6,'drv_harness':.8}
base=lambda n:n.rsplit('.',1)[0] if n[-4:-3]=='.' and n[-3:].isdigit() else n
D={}; meta=[]; tt=0
for o in obs:
    me=o.data; nm=base(o.name); keys=[k.name for k in me.shape_keys.key_blocks] if me.shape_keys else []; nv=len(me.vertices)
    K={}
    if keys:
        for k in me.shape_keys.key_blocks: q=np.empty(nv*3,np.float32); k.data.foreach_get('co',q); K[k.name]=q.reshape(-1,3)
        rk=me.shape_keys.reference_key.name
    # thinned copy without shape keys
    c=bpy.data.objects.new('tmp',me.copy()); sc.collection.objects.link(c)
    if keys: c.shape_key_clear(); c.data.vertices.foreach_set('co',K[rk].ravel()); c.data.update()
    r=RAT.get(nm,.8)
    if r<1: d=c.modifiers.new('d','DECIMATE'); d.ratio=r; d.use_collapse_triangulate=True
    dg=bpy.context.evaluated_depsgraph_get(); dg.update(); ev=c.evaluated_get(dg); m2=bpy.data.meshes.new_from_object(ev,preserve_all_data_layers=True,depsgraph=dg); m2.calc_loop_triangles(); nl=len(m2.loops); V=np.empty(len(m2.vertices)*3,np.float32); m2.vertices.foreach_get('co',V); V=V.reshape(-1,3)
    LT=np.empty(len(m2.loop_triangles)*3,np.int32); m2.loop_triangles.foreach_get('loops',LT); LV=np.empty(nl,np.int32); m2.loops.foreach_get('vertex_index',LV); N=np.empty(nl*3,np.float32); m2.corner_normals.foreach_get('vector',N); N=N.reshape(-1,3); UV=np.zeros((nl,2),np.float32)
    if m2.uv_layers: q=np.empty(nl*2,np.float32); m2.uv_layers[0].data.foreach_get('uv',q); UV=q.reshape(-1,2)
    pm=np.empty(len(m2.loop_triangles),np.int32); m2.loop_triangles.foreach_get('material_index',pm); LM=np.zeros(nl,np.int32); LM[LT.reshape(-1,3)]=pm[:,None]
    C,Pm,Ao=vcol(m2,'bcol'),vcol(m2,'bpar'),vcol(m2,'bao')
    key=np.c_[LV,LM,np.round(N*40).astype(np.int32),np.round(UV*2000).astype(np.int32)]; uq,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); vi=LV[first]; T=inv[LT].reshape(-1,3)
    D[nm+'|V']=V[vi]; D[nm+'|N']=N[first]; D[nm+'|UV']=UV[first]; D[nm+'|C']=C[vi]; D[nm+'|P']=Pm[vi]; D[nm+'|A']=Ao[vi].mean(1); D[nm+'|M']=LM[first]; D[nm+'|T']=T.astype(np.int32); tt+=len(T)
    if keys:
        # carry every key to the thinned mesh through the nearest point of the full one
        me.calc_loop_triangles(); ft=np.empty(len(me.loop_triangles)*3,np.int32); me.loop_triangles.foreach_get('vertices',ft); ft=ft.reshape(-1,3); bv=BVHTree.FromPolygons([tuple(p) for p in K[rk].tolist()],[tuple(t) for t in ft.tolist()]); W=np.zeros((len(V),3)); I=np.zeros((len(V),3),int)
        for i,p in enumerate(V):
            loc,_,ti,_=bv.find_nearest(Vector(p.tolist())); a_,b_,c_=K[rk][ft[ti]].astype(float); l=np.array(loc); v0,v1,v2=b_-a_,c_-a_,l-a_; d00,d01,d11,d20,d21=v0@v0,v0@v1,v1@v1,v2@v0,v2@v1; de=d00*d11-d01*d01; q=(d11*d20-d01*d21)/de if abs(de)>1e-18 else 0.; s=(d00*d21-d01*d20)/de if abs(de)>1e-18 else 0.; I[i]=ft[ti]; W[i]=(1-q-s,q,s)
        for k,x in K.items():
            d=((x-K[rk])[I]*W[...,None]).sum(1); D[nm+'|K|'+k]=(V+d)[vi].astype(np.float32)
    par=[]; q=o.parent
    while q is not None: par.append(base(q.name)); q=q.parent
    meta.append(dict(name=nm,mats=[base(m.name) if m else '' for m in me.materials],parents=par,mb=[list(r) for r in o.matrix_basis],keys=list(K),tris=int(len(T)),verts=int(len(vi)))); print(nm,nv,'->',len(vi),'verts',len(T),'tris',flush=True); bpy.data.objects.remove(c)
for e in col.all_objects:
    if e.type=='EMPTY': meta.append(dict(name=base(e.name),empty=1,mb=[list(r) for r in e.matrix_basis],parents=[base(e.parent.name)] if e.parent else []))
import json; np.savez(O+'kart_raw.npz',**D); json.dump(meta,open(O+'kart_raw.json','w'),indent=0); print('TOTAL',tt,'tris, %.0f s'%(time.time()-t0))
