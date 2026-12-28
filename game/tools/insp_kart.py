import bpy,sys
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(sys.argv[1],link=False) as (a,b): b.collections=['KART']
c=b.collections[0]
for o in c.all_objects:
    if o.type=='MESH' and o.data.shape_keys: print(o.name,[k.name for k in o.data.shape_keys.key_blocks])
    print('OBJ',o.name,'parent',o.parent.name if o.parent else None,'rot',[round(x,3) for x in o.rotation_euler],'scl',[round(x,2) for x in o.scale],'pinv',o.matrix_parent_inverse.is_identity if o.parent else '')
for m in bpy.data.materials:
    nt=m.node_tree; print('MAT',m.name,'nodes',len(nt.nodes),[n.bl_idname.replace('ShaderNode','') for n in nt.nodes if n.bl_idname in('ShaderNodeBsdfPrincipled','ShaderNodeBsdfTranslucent','ShaderNodeBsdfGlass','ShaderNodeBsdfTransparent','ShaderNodeMixShader','ShaderNodeEmission','ShaderNodeBsdfDiffuse','ShaderNodeBsdfGlossy','ShaderNodeTexImage')])
    for n in nt.nodes:
        if n.bl_idname=='ShaderNodeBsdfPrincipled':
            g=lambda k: ('LINK' if n.inputs[k].is_linked else ([round(x,4) for x in n.inputs[k].default_value] if hasattr(n.inputs[k].default_value,'__len__') else round(n.inputs[k].default_value,3)))
            print('    ',{k:g(k) for k in ('Base Color','Metallic','Roughness','Specular IOR Level','Coat Weight','Coat Roughness','Sheen Weight','Transmission Weight','Subsurface Weight','Normal') if k in n.inputs})
