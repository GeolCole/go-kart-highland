import sys,bpy,time,numpy as np,math; sys.path.insert(0,'/work/scene'); import stage as T, lookdev as K
from plandata import P as RL,s as SR,hd,L
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; T.build(sc,['near','plants','struct']); K.setup_render(sc,560,315,8,threads=3)
for el,az,st in ((17,254,.16),(12,249,.19),(8.5,246,.23)):
    K.SUN_ELEV=math.radians(el); K.SUN_AZ=math.radians(az); K.SKY_STRENGTH=st; K.setup_world(sc)
    for s in (40,455):
        k=int(np.argmin(np.abs(SR-s))); h=hd[k]; p=RL[k]; T.cam(sc,(p[0],p[1],1.5),h,math.radians(-7),24); sc.render.filepath=f"{T.B}work/cmp/sun_{el}_{s}.png"; bpy.ops.render.render(write_still=True)
