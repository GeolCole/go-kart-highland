import bpy,sys
from collections import defaultdict
p=sys.argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(p,link=False) as (a,b):
    print('collections',list(a.collections)); print('worlds',list(a.worlds)); print('images',list(a.images)[:60]); b.collections=list(a.collections)
def tris(me): return sum(max(0,pp.loop_total-2) for pp in me.polygons) if len(me.polygons)<300000 else len(me.loops)-2*len(me.polygons)
for c in b.collections:
    if c is None: continue
    obs=list(c.objects); t=sum((len(o.data.loops)-2*len(o.data.polygons)) for o in obs if o.type=='MESH'); print('COL',c.name,'objs',len(obs),'children',[k.name for k in c.children],'tris',t)
    if len(obs)<=int(sys.argv[2] if len(sys.argv)>2 else 40):
        for o in obs:
            if o.type=='MESH': me=o.data; print('   ',o.name,'v',len(me.vertices),'t',len(me.loops)-2*len(me.polygons),'dim',[round(x,2) for x in o.dimensions],'loc',[round(x,2) for x in o.location],'mats',[m.name if m else None for m in me.materials],'uv',len(me.uv_layers),'attr',[a.name for a in me.attributes if not a.name.startswith('.')][:12],'mods',[m.type for m in o.modifiers],'keys',len(me.shape_keys.key_blocks) if me.shape_keys else 0)
            else: print('   ',o.name,o.type,[round(x,2) for x in o.location])
