import bpy, math, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index('--')+1:]
out = argv[0]
res_x, res_y, samples = int(argv[1]), int(argv[2]), int(argv[3])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# --- Ocean surface ---
bpy.ops.mesh.primitive_plane_add(size=60, location=(0,0,0))
ocean = bpy.context.object
mod = ocean.modifiers.new('Ocean', 'OCEAN')
mod.resolution = 9
mod.viewport_resolution = 9
mod.spatial_size = 60
mod.repeat_x = 2
mod.repeat_y = 2
mod.wave_scale = 1.4
mod.wind_velocity = 18.0
mod.choppiness = 1.2
mod.wave_alignment = 0.6
mod.wave_direction = math.radians(20)
mod.damping = 0.4
FRAMES = 84
FPS = 12
SPEED = 0.6
mod.time = 3.7
mod.keyframe_insert('time', frame=1)
mod.time = 3.7 + (FRAMES - 1) / FPS * SPEED
mod.keyframe_insert('time', frame=FRAMES)
mod.use_normals = True
bpy.ops.object.shade_smooth()

# Water material: transmissive, teal absorption feel via base color
mat = bpy.data.materials.new('Water')
mat.use_nodes = True
bsdf = mat.node_tree.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (0.01, 0.20, 0.30, 1)
bsdf.inputs['Roughness'].default_value = 0.035
bsdf.inputs['Transmission Weight'].default_value = 1.0
bsdf.inputs['IOR'].default_value = 1.333
if 'Specular IOR Level' in bsdf.inputs:
    bsdf.inputs['Specular IOR Level'].default_value = 1.0

nt2 = mat.node_tree
tc = nt2.nodes.new('ShaderNodeTexCoord')
noise = nt2.nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 2.5
noise.inputs['Detail'].default_value = 7.0
noise.inputs['Roughness'].default_value = 0.75
bumpn = nt2.nodes.new('ShaderNodeBump')
bumpn.inputs['Strength'].default_value = 0.18
bumpn.inputs['Distance'].default_value = 0.05
nt2.links.new(tc.outputs['Object'], noise.inputs['Vector'])
nt2.links.new(noise.outputs['Fac'], bumpn.inputs['Height'])
nt2.links.new(bumpn.outputs['Normal'], bsdf.inputs['Normal'])
ocean.data.materials.append(mat)

# Deep floor far below so transmission darkens toward teal
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-6))
floor = bpy.context.object
fmat = bpy.data.materials.new('Deep')
fmat.use_nodes = True
fbsdf = fmat.node_tree.nodes['Principled BSDF']
fbsdf.inputs['Base Color'].default_value = (0.0, 0.06, 0.10, 1)
fbsdf.inputs['Roughness'].default_value = 1.0
floor.data.materials.append(fmat)

# --- World: Nishita sky, low warm sun ---
world = bpy.data.worlds.new('Sky')
scene.world = world
world.use_nodes = True
nt = world.node_tree
bg = nt.nodes['Background']
sky = nt.nodes.new('ShaderNodeTexSky')
sky.sky_type = 'NISHITA'
sky.sun_elevation = math.radians(10)
sky.sun_rotation = math.radians(205)
sky.altitude = 200
sky.air_density = 1.2
sky.dust_density = 0.8
nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
bg.inputs['Strength'].default_value = 0.85

# Sun light aligned roughly with sky sun for sparkle
sun_data = bpy.data.lights.new('Sun', 'SUN')
sun_data.energy = 3.0
sun_data.angle = math.radians(0.8)
sun_data.color = (1.0, 0.82, 0.62)
sun = bpy.data.objects.new('Sun', sun_data)
scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(78), 0, math.radians(205))

# --- Camera: low, grazing across the surface, portrait ---
cam_data = bpy.data.cameras.new('Cam')
cam_data.lens = 42
cam = bpy.data.objects.new('Cam', cam_data)
scene.collection.objects.link(cam)
cam.location = (0, -11, 1.9)
target = Vector((0, 6, -0.4))
direction = target - Vector(cam.location)
cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam

# --- Render ---
scene.render.engine = 'CYCLES'
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.08
scene.render.use_persistent_data = True
scene.cycles.transmission_bounces = 2
scene.render.resolution_x = res_x
scene.render.resolution_y = res_y
scene.render.resolution_percentage = 100
scene.render.filepath = out
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = -0.25
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.frame_start = int(argv[4]) if len(argv) > 4 else 1
scene.frame_end = int(argv[5]) if len(argv) > 5 else FRAMES
scene.render.fps = FPS
bpy.ops.render.render(animation=True)
print('RENDERED', out)
