"""Shared look-dev rig: identical light, sky and colour management for every asset in the Highlands kart film.
Axes: +X = east, +Y = north, +Z = up, metres."""
import bpy, math
SUN_ELEV=math.radians(17.0)      # Cromwell, 29 Dec, about 19:40 NZDT (computed solar position)
SUN_AZ=math.radians(254.0)       # compass bearing of the sun (W by S), clockwise from north
SKY_STRENGTH=0.16
def setup_world(scene, clouds=False):
    w=bpy.data.worlds.new('sky'); scene.world=w; w.use_nodes=True; nt=w.node_tree; nt.nodes.clear()
    out=nt.nodes.new('ShaderNodeOutputWorld'); bg=nt.nodes.new('ShaderNodeBackground'); sky=nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type='MULTIPLE_SCATTERING'; sky.sun_disc=True; sky.sun_elevation=SUN_ELEV
    sky.sun_rotation=SUN_AZ      # Blender: 0 = +Y (north), positive = clockwise seen from above
    sky.sun_size=math.radians(0.545); sky.sun_intensity=1.0; sky.altitude=210
    for k,v in (('air_density',1.0),('aerosol_density',0.6),('ozone_density',1.0)):
        if hasattr(sky,k): setattr(sky,k,v)
    bg.inputs['Strength'].default_value=SKY_STRENGTH
    nt.links.new(sky.outputs[0],bg.inputs[0]); nt.links.new(bg.outputs[0],out.inputs[0]); return w
def setup_render(scene,w=960,h=540,spp=32,threads=0,denoise=True):
    r=scene.render; r.engine='CYCLES'; r.resolution_x=w; r.resolution_y=h; r.resolution_percentage=100
    c=scene.cycles; c.device='CPU'; c.samples=spp; c.use_adaptive_sampling=False; c.use_denoising=denoise
    if denoise: c.denoiser='OPENIMAGEDENOISE'; c.denoising_input_passes='RGB_ALBEDO_NORMAL'
    c.max_bounces=6; c.diffuse_bounces=2; c.glossy_bounces=3; c.transmission_bounces=4; c.transparent_max_bounces=8; c.sample_clamp_indirect=4.0; c.caustics_reflective=False; c.caustics_refractive=False
    if threads: r.threads_mode='FIXED'; r.threads=threads
    r.use_persistent_data=True; r.film_transparent=False
    v=scene.view_settings; v.view_transform='AgX'; v.look='AgX - Medium High Contrast'; v.exposure=0.0; v.gamma=1.0
def camera(scene,loc,target,lens=35):
    from mathutils import Vector
    cd=bpy.data.cameras.new('cam'); co=bpy.data.objects.new('cam',cd); scene.collection.objects.link(co); co.location=loc
    co.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); cd.lens=lens; scene.camera=co; return co
def ground(scene,size=60,col=(.42,.40,.36),rough=.45):
    bpy.ops.mesh.primitive_plane_add(size=size); g=bpy.context.object; m=bpy.data.materials.new('testground'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; g.data.materials.append(m); return g
