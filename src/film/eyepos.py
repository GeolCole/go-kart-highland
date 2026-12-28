import sys,bpy; sys.path.insert(0,'../scene/kart'); import kart_rig as K
bpy.ops.wm.read_factory_settings(use_empty=True); r=K.load_kart(bpy.context.scene)
for ly,hy,br in ((0,0,0),(.04,0,0),(-.04,0,0),(0,.4,0),(0,-.4,0),(0,0,.02)):
    K.pose(r,0,0,0,lean=ly,head_yaw=hy,body_roll=br); bpy.context.view_layer.update(); M=K.eye_camera(r); print('EYE lean',ly,'head',hy,'roll',br,[round(v,3) for v in M.translation])
