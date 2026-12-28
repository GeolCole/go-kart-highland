import bpy,sys,glob,os
for f in sorted(glob.glob('assets/*.blend')):
    bpy.ops.wm.read_homefile(use_empty=True)
    with bpy.data.libraries.load(os.path.abspath(f),link=False) as (a,b): b.collections=a.collections; b.objects=a.objects
    print('==',f,round(os.path.getsize(f)/1e6),'MB objects',len(b.objects))
    for c in b.collections: print('  COLL',c.name,len(c.all_objects),'objs', sum(len(o.data.loop_triangles) if o.type=='MESH' and (o.data.calc_loop_triangles() or True) else 0 for o in c.all_objects)//1000,'k tris')
