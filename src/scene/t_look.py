import sys; sys.path.insert(0,'.')
import bpy, math; bpy.ops.wm.read_factory_settings(use_empty=True)
from lookdev import *; sc=bpy.context.scene; setup_world(sc); 
try: setup_render(sc,960,540,24,threads=4)
except Exception as e: print('look err',e)
ground(sc)
for i,(c,r) in enumerate([((.8,.8,.8),.5),((.18,.18,.18),.5),((.02,.02,.02),.5),((.7,.25,.03),.3)]):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.4,location=(i*1.1-1.6,0,.4),segments=48,ring_count=24); o=bpy.context.object; bpy.ops.object.shade_smooth(); m=bpy.data.materials.new('m%d'%i); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; o.data.materials.append(m)
camera(sc,(-1.5,-5,1.4),(0,0,.4),35); sc.render.filepath='/work/work/look.png'; bpy.ops.render.render(write_still=True)
