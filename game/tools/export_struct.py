"""structures.blend -> work/struct_raw.npz : everything built (arch, gantry, boards, fences, buildings, vehicles, statues) as one world-space mesh
with baked albedo, roughness, metal, emission and occlusion per corner."""
import bpy,sys,time,json,numpy as np; B='/work/'; O=B+'game/work/'; t0=time.time()
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
with bpy.data.libraries.load(B+'scene/assets/structures.blend',link=False) as (a,b): b.collections=['STRUCTURES']
col=b.collections[0]; sc.collection.children.link(col); bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); src=[o for o in col.all_objects if o.type=='MESH']; tmp=[]; names=[]
top={}; import os; FLIP=set(json.load(open(O+'flip.json'))) if os.path.exists(O+'flip.json') else set()      # built inside out in the film scene; harmless there, but their occlusion would be black
def walk(c,t):
    for o in c.objects: top[o.name]=t
    for k in c.children: walk(k,t)
for c in col.children: walk(c,c.name)
for i,o in enumerate(src):
    me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
    if not len(me.polygons): continue
    me.transform(o.matrix_world); 
    if o.matrix_world.determinant()<0: me.flip_normals()
    if o.name in FLIP: me.flip_normals()
    q=me.attributes.new('oid','INT','FACE'); q.data.foreach_set('value',np.full(len(me.polygons),len(names),np.int32)); 
    for l in list(me.uv_layers): me.uv_layers.remove(l)
    t=bpy.data.objects.new('t%d'%i,me); sc.collection.objects.link(t); tmp.append(t); names.append((o.name,top.get(o.name,'')))
sc.collection.children.unlink(col); bpy.ops.object.select_all(action='DESELECT') if bpy.context.object else None
for t in tmp: t.select_set(True)
bpy.context.view_layer.objects.active=tmp[0]; bpy.ops.object.join(); J=bpy.context.view_layer.objects.active; me=J.data; print('joined',len(tmp),'objects',len(me.vertices),'v',len(me.polygons),'p',len(me.materials),'mats %.0f s'%(time.time()-t0),flush=True)
D=np.load(O+'near_dump.npz'); gk=[k for k in D.files if 'GROUND' in k.upper()]; print(gk)
FIX={'ST_car_glass':((.012,.014,.016),.06,0,0),'ST_headlamp':((.55,.56,.58),.12,0,0),'ST_hut_glass':((.02,.025,.028),.06,0,0),'ST_window_glass':((.02,.024,.028),.06,0,0),'ST_chainlink_haze':((.36,.36,.35),.6,0,0),'ST_platform_mesh':((.30,.30,.30),.6,0,0)}
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=1; sc.render.threads_mode='FIXED'; sc.render.threads=2; sc.cycles.use_denoising=False; sc.cycles.use_adaptive_sampling=False
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.light_settings.distance=4.
base=lambda n:n.rsplit('.',1)[0] if n[-4:-3]=='.' and n[-3:].isdigit() else n
def wire(m,mode):
    nt=m.node_tree; N=nt.nodes; out=[n for n in N if n.bl_idname=='ShaderNodeOutputMaterial'][0]; pb=[n for n in N if n.bl_idname=='ShaderNodeBsdfPrincipled']; e=N.get('BK') or N.new('ShaderNodeEmission'); e.name='BK'
    def src(sock,dst):
        if sock.is_linked: nt.links.new(sock.links[0].from_socket,dst)
        else: v=sock.default_value; dst.default_value=v if not hasattr(v,'__len__') else tuple(v)
    for l in list(e.inputs[0].links): nt.links.remove(l)
    if base(m.name) in FIX or not pb:
        c,r,me_,em=FIX.get(base(m.name),((.1,.1,.1),.6,0.,0.)); e.inputs[0].default_value=(*c,1) if mode=='col' else (r,me_,em,1)
    elif mode=='col': src(pb[0].inputs['Base Color'],e.inputs[0])
    else:
        cc=N.get('BKC') or N.new('ShaderNodeCombineColor'); cc.name='BKC'
        for i,k in enumerate(('Roughness','Metallic')): src(pb[0].inputs[k],cc.inputs[i])
        cc.inputs[2].default_value=min(1,pb[0].inputs['Emission Strength'].default_value/2.); nt.links.new(cc.outputs[0],e.inputs[0])
    for l in list(out.inputs['Surface'].links): nt.links.remove(l)
    nt.links.new(e.outputs[0],out.inputs['Surface']); m.cycles.emission_sampling='NONE'
def bake(kind,name):
    ca=me.color_attributes.get(name) or me.color_attributes.new(name,'FLOAT_COLOR','CORNER'); me.color_attributes.active_color=ca; sc.render.bake.target='VERTEX_COLORS'; sc.render.bake.use_clear=False; bpy.ops.object.bake(type=kind,target='VERTEX_COLORS'); print('baked',name,'%.0f s'%(time.time()-t0),flush=True)
mats=[m for m in me.materials if m]
for m in mats: wire(m,'col')
bake('EMIT','bcol')
for m in mats: wire(m,'par')
bake('EMIT','bpar')
# ground below for the occlusion
H=np.load(B+'scene/near/gheight.npy')[::3,::3]; h,w_=H.shape; Y,X=np.mgrid[0:h,0:w_]; V=np.c_[X.ravel()*.9-125,Y.ravel()*.9-118,H.ravel()-.006]; i=np.arange((h-1)*w_).reshape(h-1,w_)[:,:-1].ravel(); T=np.r_[np.c_[i,i+1,i+w_+1],np.c_[i,i+w_+1,i+w_]]
g=bpy.data.meshes.new('g'); g.vertices.add(len(V)); g.vertices.foreach_set('co',V.astype('f4').ravel()); g.loops.add(len(T)*3); g.loops.foreach_set('vertex_index',T.astype('i4').ravel()); g.polygons.add(len(T)); g.polygons.foreach_set('loop_start',np.arange(0,len(T)*3,3,dtype='i4')); g.update(calc_edges=True); go=bpy.data.objects.new('g',g); sc.collection.objects.link(go); go.select_set(False)
sc.cycles.samples=24; bake('AO','bao')
me.calc_loop_triangles(); nl=len(me.loops); nt_=len(me.loop_triangles); LT=np.empty(nt_*3,np.int32); me.loop_triangles.foreach_get('loops',LT); LV=np.empty(nl,np.int32); me.loops.foreach_get('vertex_index',LV); N=np.empty(nl*3,np.float32); me.corner_normals.foreach_get('vector',N); MI=np.empty(nt_,np.int32); me.loop_triangles.foreach_get('material_index',MI); PI=np.empty(nt_,np.int32); me.loop_triangles.foreach_get('polygon_index',PI); OI=np.empty(len(me.polygons),np.int32); me.attributes['oid'].data.foreach_get('value',OI); V=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',V)
def c(n): q=np.empty(nl*4,np.float32); me.color_attributes[n].data.foreach_get('color',q); return q.reshape(-1,4)[:,:3]
np.savez(O+'struct_raw.npz',V=V.reshape(-1,3),LT=LT.reshape(-1,3),LV=LV,N=N.reshape(-1,3),MI=MI,OI=OI[PI],C=c('bcol'),P=c('bpar'),A=c('bao')[:,0]); json.dump(dict(names=names,mats=[base(m.name) if m else '' for m in me.materials]),open(O+'struct_raw.json','w')); print('DONE',nt_,'tris %.0f s'%(time.time()-t0),flush=True)
