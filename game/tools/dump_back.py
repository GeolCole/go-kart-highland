"""backdrop.blend -> arrays per object; also material summaries"""
import bpy,sys,numpy as np; B='/work/'; O=B+'game/work/'
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(B+'scene/assets/backdrop.blend',link=False) as (a,b): b.collections=list(a.collections)
D={}
for o in bpy.data.objects:
    if o.type!='MESH': continue
    me=o.data; n=o.name; assert o.matrix_basis.is_identity,n; V=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',V); D[n+'|V']=V.reshape(-1,3); me.calc_loop_triangles(); T=np.empty(len(me.loop_triangles)*3,np.int32); me.loop_triangles.foreach_get('vertices',T); D[n+'|T']=T.reshape(-1,3)
    p=np.empty(len(me.loop_triangles),np.int32); me.loop_triangles.foreach_get('material_index',p); D[n+'|MI']=p.astype(np.uint8); s=np.empty(len(me.polygons),bool); me.polygons.foreach_get('use_smooth',s); print(n,'smooth',s.mean(),'mats',[m.name for m in me.materials])
    if me.uv_layers and 'Far' in n: u=np.empty(len(me.loops)*2,np.float32); me.uv_layers[0].data.foreach_get('uv',u); L=np.empty(len(me.loop_triangles)*3,np.int32); me.loop_triangles.foreach_get('loops',L); D[n+'|LUV']=u.reshape(-1,2)[L].reshape(-1,3,2)
    c=me.attributes.get('Col')
    if c is not None: k=len(c.data[0].color) if c.data_type in('FLOAT_COLOR','BYTE_COLOR') else 3; q=np.empty(len(c.data)*k,np.float32); c.data.foreach_get('color' if k==4 else 'vector',q); D[n+'|C']=q.reshape(-1,k)[:,:4].astype(np.float32); print('   col',c.data_type,c.domain,q.reshape(-1,k).mean(0).round(3))
np.savez(O+'back_dump.npz',**D)
for m in bpy.data.materials:
    nt=m.node_tree; print('MAT',m.name,[(n.bl_idname.replace('ShaderNode',''),[ (i.name,round(i.default_value,3)) for i in n.inputs if not i.is_linked and hasattr(i,'default_value') and isinstance(i.default_value,float)][:6]) for n in nt.nodes if 'Bsdf' in n.bl_idname or 'Emission' in n.bl_idname or 'Attribute' in n.bl_idname or 'Math' in n.bl_idname or 'Noise' in n.bl_idname][:14])
