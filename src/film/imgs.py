import bpy,sys,os
for f in sys.argv[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(f,link=True) as (a,b): b.images=a.images
    print('==',os.path.basename(f)); 
    for i in bpy.data.images:
        if i.source=='FILE': print('  ','packed' if i.packed_file else 'EXTERNAL',i.filepath,tuple(i.size) if not i.packed_file else '')
