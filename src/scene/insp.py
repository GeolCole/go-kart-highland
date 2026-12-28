import bpy,sys
f=sys.argv[1]; bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(f,link=False) as (a,b): b.collections=list(a.collections); b.objects=[]
tot=0
for c in bpy.data.collections:
    o=[(q.name,len(q.data.polygons) if q.type=='MESH' else q.type,tuple(round(x,2) for x in q.dimensions),[round(x,2) for x in q.location]) for q in c.objects]
    n=sum(q[1] for q in o if isinstance(q[1],int)); tot+=n; print(c.name,'objs',len(o),'polys',n,'children',[k.name for k in c.children]); [print('   ',q) for q in o[:int(sys.argv[2]) if len(sys.argv)>2 else 4]]
print('total polys',tot,'materials',len(bpy.data.materials),'images',[(i.name,tuple(i.size)) for i in bpy.data.images][:20])
