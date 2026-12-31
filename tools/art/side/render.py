"""Photographs one vehicle from its right side.   python render.py <name> <out folder> [dots per metre] [samples] [part, all if left out]
Writes <out>/<name>[-part]-sun.exr and -sky.exr (the light of the sun alone and of the sky alone, as src/view/rig.ts puts them together) and
-map.exr with the direction, the distance, the plain colour and the number of the thing at every dot, for the ink lines and for the game."""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import vehicles
name, out = sys.argv[1], sys.argv[2]; WISH = sys.argv[3] if len(sys.argv) > 3 else '300'; N = int(sys.argv[4]) if len(sys.argv) > 4 else 48; only = sys.argv[5] if len(sys.argv) > 5 else None
if name.startswith('w_'): # one wheel alone, standing on the ground
    R0 = getattr(vehicles, name).__defaults__[0]; wheel('one', getattr(vehicles, name)); place('one', 0, R0, 0, 0, 'wheel0', False); info = dict(name=name, tyre=[2 * R0], frame=[-R0 - .04, R0 + .04, 2 * R0 + .04])
else: info = getattr(vehicles, name)()
x0, x1, z1 = info['frame']; z0 = -.06; W, H = x1 - x0, z1 - z0; DOTS = float(WISH[1:]) / W if WISH[0] == 'w' else float(WISH) # 'w2400': a picture 2400 dots wide
if only:
    for o in list(C.objects): o.hide_render = o.get('part') != only
def light(kind): # the game's own sun, high on the right and a little towards the viewer
    if kind == 'sun': d = bpy.data.lights.new('s', 'SUN'); d.energy = 4.2; d.angle = .06; o = bpy.data.objects.new('s', d); C.objects.link(o); o.rotation_euler = Vector((.396, -.594, .693)).to_track_quat('Z', 'Y').to_euler(); return o
SUN = light('sun'); w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links; c = n.new('ShaderNodeTexCoord'); s = n.new('ShaderNodeSeparateXYZ'); l.new(c.outputs['Generated'], s.inputs[0]); r = n.new('ShaderNodeValToRGB'); l.new(s.outputs['Z'], r.inputs[0]); e = r.color_ramp.elements; e[0].position = 0; e[0].color = (.30, .22, .16, 1); e[1].position = .75; e[1].color = (.80, .92, 1.05, 1); q = e.new(.10); q.color = (.95, .88, .80, 1); l.new(r.outputs[0], n['Background'].inputs[0])
# In front of the viewer lies ground too: below the horizon the ramp gives its first colour
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(W, H); cam.clip_end = 60; o = bpy.data.objects.new('c', cam); C.objects.link(o); o.location = ((x0 + x1) / 2, -20, (z0 + z1) / 2); o.rotation_euler = (pi / 2, 0, 0); S.camera = o
R = S.render; R.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = N; S.cycles.use_denoising = True; S.cycles.max_bounces = 5; S.cycles.transparent_max_bounces = 12; R.film_transparent = True; R.resolution_x, R.resolution_y = round(W * DOTS), round(H * DOTS); S.view_settings.view_transform = 'Raw'; R.use_persistent_data = True
V = S.view_layers[0]; I = R.image_settings
if hasattr(I, 'media_type'): I.media_type = 'MULTI_LAYER_IMAGE'
I.file_format = 'OPEN_EXR_MULTILAYER'; I.color_depth = '32'; tag = f'{out}/{name}' + (f'-{only}' if only else '')
def shoot(kind): R.filepath = f'{tag}-{kind}.exr'; bpy.ops.render.render(write_still=True)
w.node_tree.nodes['Background'].inputs[1].default_value = 0; shoot('sun'); SUN.hide_render = True; w.node_tree.nodes['Background'].inputs[1].default_value = 1; shoot('sky')
V.use_pass_normal = V.use_pass_z = V.use_pass_diffuse_color = V.use_pass_object_index = True; S.cycles.samples = 8; S.cycles.use_denoising = False; S.cycles.pixel_filter_type = 'BOX'; S.cycles.filter_width = .01; shoot('map')
json.dump({**{k: v for k, v in info.items()}, 'x0': x0, 'z0': z0, 'W': W, 'H': H, 'dots': DOTS}, open(f'{tag}.json', 'w'))
