"""Light calibration: irradiance of sun disc and sky on a white horizontal plane and as function of direction; clear-sky panorama without the sun disc."""
import sys,bpy,math,numpy as np; B='/work/'; sys.path[:0]=[B+'scene',B+'scene/backdrop']
import lookdev as K
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; w=K.setup_world(sc); K.setup_render(sc,64,64,256,threads=2,denoise=False)
sky=[n for n in w.node_tree.nodes if n.bl_idname=='ShaderNodeTexSky'][0]
from mathutils import Matrix,Vector
def render():
    sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_depth='32'; sc.render.filepath=B+'game/work/_c.exr'; bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(B+'game/work/_c.exr',check_existing=False); a=np.array(im.pixels[:],np.float32).reshape(im.size[1],im.size[0],-1)[...,:3]; bpy.data.images.remove(im); return a
# white plane facing direction n, camera looking at it, plane alone: gives E/pi
me=bpy.data.meshes.new('p'); me.from_pydata([(-1,-1,0),(1,-1,0),(1,1,0),(-1,1,0)],[],[(0,1,2,3)]); o=bpy.data.objects.new('p',me); sc.collection.objects.link(o)
m=bpy.data.materials.new('w'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); d=nt.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value=(1,1,1,1); d.inputs[1].default_value=0; ou=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(d.outputs[0],ou.inputs[0]); me.materials.append(m)
cd=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cd); sc.collection.objects.link(co); sc.camera=co; cd.type='ORTHO'; cd.ortho_scale=.5
az,el=math.radians(254),math.radians(17); S=np.array([math.sin(az)*math.cos(el),math.cos(az)*math.cos(el),math.sin(el)])
dirs={'up':(0,0,1),'sun':tuple(S),'south':(0,-1,0),'north':(0,1,0),'east':(1,0,0),'west':(-1,0,0),'down':(0,0,-1)}
res={}
for disc in (True,False):
    sky.sun_disc=disc
    for k,n in dirs.items():
        q=Vector(n).to_track_quat('Z','Y'); M=q.to_matrix().to_4x4(); o.matrix_world=M; co.matrix_world=M@Matrix.Translation((0,0,5)); res[k,disc]=render().reshape(-1,3).mean(0)
for k in dirs: a,b=res[k,True],res[k,False]; print(k,'with',a.round(4),'sky',b.round(4),'sun',(a-b).round(4))
Esun=(res['sun',True]-res['sun',False]); print('SUN normal irradiance/pi',Esun.tolist()); print('SKY up /pi',res['up',False].tolist())
np.save(B+'game/work/calib.npy',np.array([Esun]+[res[k,False] for k in dirs]))
# panorama of the clear sky without the disc, 512 x 256 full sphere
bpy.data.objects.remove(o); sky.sun_disc=False; cd.type='PANO'
try: cd.panorama_type='EQUIRECTANGULAR'
except Exception: cd.cycles.panorama_type='EQUIRECTANGULAR'
sc.render.resolution_x,sc.render.resolution_y=1024,512; sc.cycles.samples=4; co.matrix_world=Matrix.Rotation(math.pi/2,4,'X'); a=render(); np.save(B+'game/work/sky_clear.npy',a[::-1]); print('pano',a.shape,a.min(),a.max())
p=np.load(B+'scene/backdrop/data/sky_pano.npy'); print('old pano',p.shape,p.min(),p.max())
