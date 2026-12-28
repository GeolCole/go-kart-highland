"""Contact sheet: every variant of the plant library under the film light."""
import sys,bpy,math,numpy as np; sys.path.insert(0,'/work/scene'); import stage as T, lookdev as K, nlib as L
grp=sys.argv[1].split(','); out=sys.argv[2]; bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; F=L.append_colls(T.pick('flora.blend'),grp); x=0; y=0; W=0
for g in grp:
    os_=sorted(F[g].objects,key=lambda o:o.name); x=0; hmax=max(o.dimensions.z for o in os_); 
    for o in os_:
        w=max(o.dimensions.x,o.dimensions.y)*1.08; q=bpy.data.objects.new('i_'+o.name,o.data); sc.collection.objects.link(q); q.location=(x+w/2,y,0); x+=w
        c=bpy.data.curves.new('t','FONT'); c.body=o.name[-14:]; c.size=.22*max(1,w/2.2); t=bpy.data.objects.new('t',c); sc.collection.objects.link(t); t.location=(q.location.x-w*.4,y-w*.55,.02); t.rotation_euler=(math.radians(60),0,0)
    W=max(W,x); y+=max(max(o.dimensions.y for o in os_)*1.4,hmax*1.15)+.5
K.setup_world(sc); K.setup_render(sc,960,int(960*min(1.1,(y*.75+2)/W)),10,threads=2); K.ground(sc,200,(.30,.26,.2),.8); cam=K.camera(sc,(W/2,-W*1.1,W*.75),(W/2,y*.42,0),35); cam.data.type='ORTHO'; cam.data.ortho_scale=W*1.03; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
