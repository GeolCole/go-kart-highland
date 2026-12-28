"""near.blend -> plain arrays (tyre, bolt and litter instances, belts, posts, concrete with its shader coordinates)."""
import bpy,sys,numpy as np; B='/work/'; O=B+'game/work/'
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(B+'scene/near/near.blend',link=False) as (a,b): b.collections=list(a.collections)
D={}
def arr(me,name):
    at=me.attributes[name]; k={'FLOAT':('value',1,np.float32),'FLOAT_VECTOR':('vector',3,np.float32),'INT':('value',1,np.int32)}[at.data_type]; q=np.empty(len(at.data)*k[1],k[2]); at.data.foreach_get(k[0],q); return q.reshape(-1,k[1]) if k[1]>1 else q
for o in bpy.data.objects:
    if o.type!='MESH' or o.name=='GROUND_NEAR': continue
    me=o.data; n=o.name; V=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',V); D[n+'|V']=V.reshape(-1,3)
    if len(me.polygons):
        me.calc_loop_triangles(); T=np.empty(len(me.loop_triangles)*3,np.int32); me.loop_triangles.foreach_get('vertices',T); D[n+'|T']=T.reshape(-1,3)
        if me.uv_layers: u=np.empty(len(me.loops)*2,np.float32); me.uv_layers[0].data.foreach_get('uv',u); li=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',li); U=np.zeros((len(me.vertices),2),np.float32); U[li]=u.reshape(-1,2); D[n+'|UV']=U
    for at in me.attributes:
        if at.name in('position','sharp_face','UVMap') or at.name.startswith('.') or at.domain!='POINT': continue
        D[n+'|'+at.name]=arr(me,at.name)
np.savez(O+'near_dump.npz',**D)
for k,v in D.items(): print(k,v.shape,v.dtype)
