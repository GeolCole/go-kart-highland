import sys,bpy,time,numpy as np,math; sys.path.insert(0,'/work/scene'); import stage as T, lookdev as K
from plandata import P as RL,s as SR,hd,L
a=dict(q.split('=') for q in sys.argv[1:]); parts=a.get('parts','near,plants').split(','); bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; T.build(sc,parts); K.setup_world(sc); K.setup_render(sc,int(a.get('w',960)),int(a.get('h',540)),int(a.get('spp',12)),threads=int(a.get('th',3)))
for i,q in enumerate(a['s'].split(',')):
    s,off,z,pitch,lens,dy=[float(v) for v in (q.split(':')+['0','1.5','-6','28','0'][len(q.split(':'))-1:])]; k=int(np.argmin(np.abs(SR-s))); h=hd[k]; p=RL[k]+off*np.array([-np.sin(h),np.cos(h)]); T.cam(sc,(p[0],p[1],z),h+math.radians(dy),math.radians(pitch),lens); sc.render.filepath=f"/work/work/{a.get('o','l1')}_{i}.png"; t=time.time(); bpy.ops.render.render(write_still=True); print('render',i,q,round(time.time()-t,1))
