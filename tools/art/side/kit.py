"""Tools for the side-on vehicles of the game: every one is built here as a real 3D model, in metres, from researched measurements, and
photographed exactly from its right side (render.py). x forward, y away from the viewer, z up; the ground is z = 0.
Flat panels are painted once from the side at a millimetre a dot and laid over a curved skin, so a line, a window or a wheel arch is as crisp
as it was measured; everything that stands out from a real one (tubes, springs, arms, tyres with every lug) is a body of its own."""
import bpy, bmesh, math, os, random
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__)); TMP = os.environ.get('SIDE_TMP', '/tmp/side'); os.makedirs(TMP, exist_ok=True)
FONT = os.environ.get('SIDE_FONTS', os.path.join(HERE, '../../icon')); PART = ['body']; M = {}; pi = math.pi
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = S.collection

# ---------- Materials: a colour with some life in it, and dust of the trail that lies low and on what looks up ----------
def mat(name, col, rough=.5, metal=0, dust=.3, coat=0, bump=0, scale=30, emit=0, low=.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; p = n['Principled BSDF']; I = p.inputs
    I['Roughness'].default_value = rough; I['Metallic'].default_value = metal; I['Coat Weight'].default_value = coat; I['Coat Roughness'].default_value = .12
    if emit: I['Emission Color'].default_value = (*col, 1); I['Emission Strength'].default_value = emit
    shade(m, None, col, dust, low)
    if bump: c = n.new('ShaderNodeTexCoord'); q = n.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = 8; l.new(c.outputs['Object'], q.inputs['Vector']); u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .01; l.new(q.outputs['Fac'], u.inputs['Height']); l.new(u.outputs[0], I['Normal'])
    M[name] = m; return m
DUST = (.40, .235, .125)
def shade(m, image, col, dust, low, clean=None):
    n, l = m.node_tree.nodes, m.node_tree.links; p = n['Principled BSDF']; g = n.new('ShaderNodeNewGeometry'); s = n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Normal'], s.inputs[0]); w = n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Position'], w.inputs[0])
    t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 5; t.inputs['Detail'].default_value = 9; t.inputs['Roughness'].default_value = .62; l.new(g.outputs['Position'], t.inputs['Vector'])
    def calc(op, a, b, c=None):
        q = n.new('ShaderNodeMath'); q.operation = op; q.use_clamp = False
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: l.new(v, q.inputs[i])
        return q.outputs[0]
    up = calc('MULTIPLY', s.outputs['Z'], .35); deep = calc('MULTIPLY', calc('MAXIMUM', calc('SUBTRACT', 1.0, calc('MULTIPLY', w.outputs['Z'], 1.0)), 0), low); a = calc('ADD', calc('ADD', up, deep), calc('MULTIPLY', calc('SUBTRACT', t.outputs['Fac'], .5), 2.2)); a = calc('MULTIPLY', calc('MINIMUM', calc('MAXIMUM', a, 0), 1), dust)
    if clean: a = calc('MULTIPLY', a, calc('MINIMUM', calc('MAXIMUM', calc('SUBTRACT', calc('MULTIPLY', clean, 8.0), 1.0), .12), 1)) # what is as smooth as glass keeps little of it
    x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; l.new(a, x.inputs['Factor']); x.inputs['B'].default_value = (*DUST, 1)
    if image: l.new(image, x.inputs['A'])
    else: x.inputs['A'].default_value = (*col, 1)
    l.new(x.outputs['Result'], p.inputs['Base Color'])
def lin(h): h = h.lstrip('#'); return tuple(((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4))
def stock():
    mat('rubber', (.030, .027, .025), .82, dust=.45, bump=.25, scale=60); mat('lug', (.105, .066, .043), .85, dust=.55, bump=.3, scale=70); mat('lugtop', (.060, .045, .036), .8, dust=.5)
    mat('tube', (.030, .031, .034), .36, .3, .22, coat=.3); mat('black', (.022, .022, .024), .5, 0, .28); mat('matt', (.035, .034, .034), .8, 0, .35); mat('dark', (.010, .010, .011), .95, 0, .15); mat('liner', (.018, .017, .017), .9, 0, .4)
    mat('alu', (.62, .63, .65), .30, .9, .15); mat('steel', (.30, .30, .31), .38, .9, .25); mat('iron', (.13, .13, .135), .5, .7, .35); mat('chrome', (.85, .85, .86), .10, 1, .06); mat('bronze', (.42, .24, .085), .34, .8, .22)
    mat('red', (.52, .022, .014), .34, 0, .12, coat=.5); mat('orange', (.80, .17, .015), .38, 0, .12, coat=.3); mat('blue', (.03, .16, .46), .32, .3, .12, coat=.4); mat('gold', (.60, .36, .07), .28, .9, .12); mat('yellow', (.75, .42, .02), .4, 0, .15, coat=.3)
    mat('spring', (.62, .022, .014), .34, 0, .05, coat=.5, emit=.10); mat('seat', (.045, .043, .045), .75, 0, .2); mat('suit', (.10, .115, .14), .8, 0, .2); mat('white', (.62, .60, .55), .4, 0, .15, coat=.4); mat('visor', (.012, .016, .026), .07, .2, .04, coat=1); mat('glass', (.020, .030, .034), .08, .1, .1, coat=1)
    mat('lamp', (1, .84, .55), .3, 0, 0, emit=1.6); mat('tail', (.85, .03, .015), .3, 0, 0, emit=.7); mat('amber', (1, .38, .03), .3, 0, 0, emit=.6); mat('rope', (.36, .30, .20), .9, 0, .2); mat('hose', (.02, .02, .021), .6, 0, .15); mat('letter', (.20, .185, .165), .7, dust=.25); mat('canvas', (.12, .11, .07), .95, 0, .3, bump=.3)
stock()

# ---------- Bodies ----------
def put(o, m, smooth=False):
    if o.name not in C.objects: C.objects.link(o)
    if m: o.data.materials.append(M[m] if isinstance(m, str) else m)
    if smooth and o.type == 'MESH':
        for f in o.data.polygons: f.use_smooth = True
    o['part'] = PART[-1]; put.n += 1; o.pass_index = put.n; return o
put.n = 0
class part: # `with part('axle0'):` what is made inside belongs to that layer of the game's picture
    def __init__(s, n): s.n = n
    def __enter__(s): PART.append(s.n)
    def __exit__(s, *a): PART.pop()
def mesh(v, f, m, smooth=False): d = bpy.data.meshes.new('m'); d.from_pydata([tuple(p) for p in v], [], f); d.update(); return put(bpy.data.objects.new('m', d), m, smooth)
def fillet(pts, r):
    """A bent tube has round corners: every corner of the line gets an arc of about radius r."""
    P = [Vector(p) for p in pts]; out = [P[0]]
    for a, b, c in zip(P, P[1:], P[2:]):
        u, w = (a - b), (c - b); lu, lw = u.length, w.length; u.normalize(); w.normalize(); ang = u.angle(w, pi); cut = min(r / max(math.tan(ang / 2), 1e-3), lu * .45, lw * .45); p, q = b + u * cut, b + w * cut
        for i in range(9): t = i / 8; out.append(p * (1 - t) ** 2 + b * 2 * t * (1 - t) + q * t * t)
    return out + [P[-1]]
def tube(pts, r=.022, m='tube', bend=.07, res=5):
    P = fillet(pts, bend) if bend and len(pts) > 2 else [Vector(p) for p in pts]; c = bpy.data.curves.new('t', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = res; c.use_fill_caps = True; s = c.splines.new('POLY'); s.points.add(len(P) - 1)
    for p, q in zip(s.points, P): p.co = (*q, 1)
    return put(bpy.data.objects.new('t', c), m)
def rod(a, b, r, m): return tube([a, b], r, m, 0)
def both(pts, r=.022, m='tube', bend=.07):
    for k in (1, -1): tube([(x, y * k, z) for x, y, z in pts], r, m, bend)
def ball(at, r, m, sc=(1, 1, 1)): d = bpy.data.meshes.new('b'); b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=32, v_segments=18, radius=r); b.to_mesh(d); b.free(); o = put(bpy.data.objects.new('b', d), m, True); o.location = at; o.scale = sc; return o
def lathe(prof, m, n=96, at=(0, 0, 0), smooth=True): # profile of (radius, y) turned round the y axis; y to the viewer is minus
    v, f, k = [], [], len(prof)
    for i in range(n): a = 2 * pi * i / n; v += [(r * math.cos(a), y, r * math.sin(a)) for r, y in prof]
    for i in range(n):
        for j in range(k - 1): f.append((i * k + j, i * k + j + 1, (i + 1) % n * k + j + 1, (i + 1) % n * k + j))
    o = mesh(v, f, m, smooth); o.location = at; o.modifiers.new('e', 'EDGE_SPLIT').split_angle = math.radians(38); return o
def disc(at, r, y0, y1, m, n=48, edge=.004): return lathe([(0, y1), (r - edge, y1), (r, y1 + edge), (r, y0)], m, n, at) # a round thing that faces the viewer, from y0 (far) to y1 (near)
def box(at, size, m, rot=(0, 0, 0), bev=.010, seg=5):
    d = bpy.data.meshes.new('x'); b = bmesh.new(); bmesh.ops.create_cube(b, size=1); bmesh.ops.scale(b, vec=size, verts=b.verts); b.to_mesh(d); b.free(); o = put(bpy.data.objects.new('x', d), m); o.location = at; o.rotation_euler = rot
    if bev: q = o.modifiers.new('b', 'BEVEL'); q.width = min(bev, min(size) * .45); q.segments = seg; q.harden_normals = False
    return o
def plate(pts, y0, y1, m, bev=.005): # a flat shape seen from the side, [x, z] points, from y0 (near) to y1 (far)
    k = len(pts); v = [(x, y0, z) for x, z in pts] + [(x, y1, z) for x, z in pts]; o = mesh(v, [tuple(range(k)), tuple(range(k, 2 * k))[::-1]] + [(i, i + k, (i + 1) % k + k, (i + 1) % k) for i in range(k)], m)
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free()
    if bev: q = o.modifiers.new('b', 'BEVEL'); q.width = bev; q.segments = 3; q.limit_method = 'ANGLE'
    return o
def words(text, at, size, m, turn=0, font='sc.ttf', depth=.003, shear=0, flip=False):
    c = bpy.data.curves.new('w', 'FONT'); c.body = text; c.font = bpy.data.fonts.load(os.path.join(FONT, font)); c.size = size; c.extrude = depth; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.shear = shear; o = put(bpy.data.objects.new('w', c), m); o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'Y') @ Matrix.Rotation(pi / 2, 4, 'X'); return o

# ---------- Springs, dampers, arms ----------
def bolt(at, r=.012, m='steel', out=.010): lathe([(0, -out), (r * .8, -out), (r, -out * .6), (r, 0)], m, 6, at, False)
def coil(a, b, R=.055, r=.010, n=9, m='spring'):
    a, b = Vector(a), Vector(b); d = b - a; q = d.to_track_quat('Z', 'Y'); P = [a + q @ Vector((R * math.cos(i / 20 * 2 * pi), R * math.sin(i / 20 * 2 * pi), d.length * i / (n * 20))) for i in range(n * 20 + 1)]; tube(P, r, m, 0, 4)
def along(a, b, k): return Vector(a).lerp(Vector(b), k)
def coilover(a, b, R=.055, r=.0105, n=9, spring='spring', can='alu', can2=True, low=.10, high=.86, wide=None):
    """a on the axle, b on the frame: bright rod, body, coil between two seats, eyes at both ends and, on racing dampers, the reservoir beside it."""
    w = wide or R * .62; rod(a, b, w * .36, 'chrome'); rod(along(a, b, .44), along(a, b, .97), w, can); coil(along(a, b, low), along(a, b, high), R, r, n, spring)
    for k in (low, high): rod(along(a, b, k - .012), along(a, b, k + .012), R + r * 1.3, 'black')
    for p in (a, b): eye(p, w * .95)
    if can2: d = Vector((.0, -.0, 0)); p, q = along(a, b, .52), along(a, b, .95); s = Vector((R * 2.0, .02, 0)); rod(p + s, q + s, w * .85, 'black'); rod(p + s, p + s + (q - p) * .10, w * .92, spring); rod(p + s + (q - p) * .92, p + s + (q - p) * 1.0, w * .92, 'alu')
def damper(a, b, r=.032, body='alu', k=.55, ring='red'): # a bypass or plain damper: rod below, body above
    rod(a, b, r * .36, 'chrome'); rod(along(a, b, 1 - k), along(a, b, .96), r, body); rod(along(a, b, 1 - k), along(a, b, 1 - k + .03), r * 1.12, ring); eye(a, r * .9); eye(b, r * .9)
def eye(p, r): x, y, z = p; disc((x, y, z), r, .03, -.03, 'iron', 28); disc((x, y, z), r * .55, .0, -.038, 'chrome', 20)
def link(a, b, r=.026, m='steel'): # an arm with a joint at each end
    rod(along(a, b, .05), along(a, b, .95), r, m)
    for k, j in ((.05, .13), (.95, .87)): rod(along(a, b, k), along(a, b, j), r * .72, 'iron')
    for p in (a, b): eye(p, r * 1.35)
def shaft(a, b, r=.030, m='steel'): # a driveshaft with its two crosses
    rod(along(a, b, .08), along(a, b, .92), r, m); rod(along(a, b, .55), along(a, b, .75), r * 1.22, 'iron')
    for k in (.05, .95): ball(along(a, b, k), r * 1.45, 'iron')
def axle(x, z, half, r=.055, diff=(0, .16), m='iron', cover='black'): # a live axle seen from its end: tubes, the round housing, brake
    rod((x, -half, z), (x, half, z), r, m); o = ball((x, diff[0], z), diff[1], m, (1.0, .85, 1.0)); disc((x, -half + .02, z), .15, .02, -.008, 'steel', 48); box((x + .10, -half + .015, z + .08), (.09, .06, .12), 'red', (0, .8, 0), .015)
def winch(x, z, wide=.30, rope='rope', y=0): # drum with rope between motor and gears, fairlead and hook in front
    lathe([(.045, -wide / 2), (.045, wide / 2)], rope, 32, (x, y, z))
    for k in (-1, 1): box((x, y + k * (wide / 2 + .05), z), (.13, .10, .13), 'black', bev=.03)
    box((x, y - wide / 2 - .02, z + .070), (.11, .04, .035), 'steel', bev=.006); box((x + .085, y, z - .01), (.022, wide * .8, .07), 'alu', bev=.008); hook((x + .115, y, z - .03))
def hook(p, m='red', r=.022): x, y, z = p; tube([(x, y, z + .02), (x + .035, y, z), (x + .035, y, z - .04), (x + .005, y, z - .055), (x - .015, y, z - .035)], .0085, m, .02)
def shackle(p, m='orange', r=.028): x, y, z = p; tube([(x - r * .8, y, z), (x - r, y, z - r * 1.2), (x, y, z - r * 2.2), (x + r, y, z - r * 1.2), (x + r * .8, y, z)], .009, m, .03); rod((x - r * 1.1, y, z), (x + r * 1.1, y, z), .008, 'steel')
def lampod(at, r=.07, deep=.09, m='black', way=1): # a round lamp that looks forward, seen from the side
    x, y, z = at; o = lathe([(0, 0), (r * .55, 0), (r, deep * .7), (r, deep)], m, 32); o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(-pi / 2 * way, 4, 'Z') @ Matrix.Rotation(0, 4, 'Y'); g = ball((x + way * deep * .95, y, z), r * .95, 'lamp', (.22, 1, 1)); return g

# ---------- Wheels, built round the y axis; the outer face looks at the viewer ----------
def lugs(R, W, n, rows, deep, m='lug', shrink=.90):
    """Blocks of the tread. rows: (from, to across in shares of the half width, length in shares of the pitch, skew, phase)."""
    v, f = [], []; p = 2 * pi / n
    for i in range(n):
        for y0, y1, w, skew, ph in rows:
            k = len(v); a = (i + ph) * p
            for r, g in ((R - deep, 1.10), (R, shrink)):
                for y, da in ((y0, 0), (y1, skew)):
                    for s in (-1, 1): q = a + (da + s * w * g / 2) * p; v.append((r * math.cos(q), y * W, r * math.sin(q)))
            f += [(k, k + 1, k + 3, k + 2), (k + 4, k + 6, k + 7, k + 5), (k, k + 4, k + 5, k + 1), (k + 2, k + 3, k + 7, k + 6), (k, k + 2, k + 6, k + 4), (k + 1, k + 5, k + 7, k + 3)]
    o = mesh(v, f, m); b = o.modifiers.new('b', 'BEVEL'); b.width = min(.006, deep * .25); b.segments = 2; return o
def shoulder(R, W, n, sets, m='lug'):
    """The lugs come round the shoulder and down the side wall. sets: (phase, length in shares of the pitch, inner radius share, how far they stand out, skew)."""
    v, f = [], []; p = 2 * pi / n
    for i in range(n):
        for ph, w, low, out, skew in sets:
            k = len(v); a = (i + ph) * p
            for r, y, g, sk in ((R * .996, -W * .99, 1.0, 0), (R * (low + .02), -W * 1.05, .80, skew)):
                for o in (0, -out):
                    for s in (-1, 1): q = a + (sk + s * w * (g if not o else g * .86) / 2) * p; v.append(((r - (.006 if o else 0)) * math.cos(q), y + o, (r - (.006 if o else 0)) * math.sin(q)))
            f += [(k + 2, k + 3, k + 7, k + 6), (k, k + 2, k + 6, k + 4), (k + 1, k + 5, k + 7, k + 3), (k + 4, k + 6, k + 7, k + 5), (k, k + 1, k + 3, k + 2)]
    o = mesh(v, f, m); b = o.modifiers.new('b', 'BEVEL'); b.width = .004; b.segments = 2; return o
def carcass(R, W, rim, bulge=1.08, m='rubber'):
    side = [(rim * .97, .72), (rim * 1.02, .93), (rim + (R - rim) * .25, bulge - .02), (rim + (R - rim) * .5, bulge), (rim + (R - rim) * .75, bulge - .05), (R * .955, .95), (R * .962, .80), (R * .965, 0)]
    lathe([(r, -W * y) for r, y in side], m, 144); lathe([(r, W * y) for r, y in side], m, 96)
    for k in (.30, .62): rr = rim + (R - rim) * k; tube([(rr * math.cos(i / 60 * 2 * pi), -W * (bulge - .005), rr * math.sin(i / 60 * 2 * pi)) for i in range(61)], .0028, m, 0, 2)
def around(text, r, y, size, a0, m='letter'):
    for i, ch in enumerate(text):
        if ch != ' ': a = a0 - i * size * .52 / r; words(ch, (r * math.cos(a), y, r * math.sin(a)), size, m, pi / 2 - a, depth=.0025)
def ring(n, r, f):
    for i in range(n): a = 2 * pi * i / n; f(a, r * math.cos(a), r * math.sin(a))
def spoke(a, r0, r1, w0, w1, y0, y1, deep, m, mid=None): # an arm of the rim from radius r0 to r1, w wide, its face from y0 to y1
    v = []; R = [(r0, w0, y0), ((r0 + r1) / 2, mid or (w0 + w1) / 2, (y0 + y1) / 2), (r1, w1, y1)]; c, s = math.cos(a), math.sin(a)
    for r, w, y in R:
        for yy in (y, y + deep):
            for k in (-.5, .5): v.append((r * c - k * w * s, yy, r * s + k * w * c))
    f = [(0, 1, 5, 4), (4, 5, 9, 8), (2, 6, 7, 3), (6, 10, 11, 7), (0, 4, 6, 2), (4, 8, 10, 6), (1, 3, 7, 5), (5, 7, 11, 9), (0, 2, 3, 1), (8, 9, 11, 10)]; o = mesh(v, f, m); b = o.modifiers.new('b', 'BEVEL'); b.width = min(.007, w0 * .2); b.segments = 3; return o
WHEELS = {}
def wheel(name, build):
    """Builds a wheel once and keeps it as a part to be placed; so it can also be photographed alone."""
    before = set(C.objects); PART.append('wheel'); build(); PART.pop(); g = bpy.data.collections.new(name)
    for o in set(C.objects) - before: C.objects.unlink(o); g.objects.link(o)
    WHEELS[name] = g; return g
def place(name, x, z, y, spin=0, which='wheel0', far=True):
    for k in ((1, -1) if far else (1,)):
        e = bpy.data.objects.new('w', None); e.instance_type = 'COLLECTION'; e.instance_collection = WHEELS[name]; C.objects.link(e); e['part'] = which if k > 0 else 'far'; e.matrix_world = Matrix.Translation((x, -y * k, z)) @ Matrix.Rotation(0 if k > 0 else pi, 4, 'Z') @ Matrix.Rotation(spin, 4, 'Y')

# ---------- Painted panels ----------
class Panel:
    """A sheet of bodywork seen from the side. Draw on it in metres; `skin` lays it over a curved surface. DOT dots a metre."""
    DOT = 800
    def __init__(s, x0, x1, z0, z1): s.b = (x0, x1, z0, z1); s.w, s.h = round((x1 - x0) * s.DOT), round((z1 - z0) * s.DOT); new = lambda mode, v: Image.new(mode, (s.w, s.h), v); s.col, s.rough, s.high, s.metal, s.mask = new('RGB', (128, 128, 128)), new('L', 90), new('L', 128), new('L', 0), new('L', 0)
    def p(s, q): return ((q[0] - s.b[0]) * s.DOT, (s.b[3] - q[1]) * s.DOT)
    def on(s, im): return ImageDraw.Draw(im)
    def shape(s, pts, on=True): s.on(s.mask).polygon([s.p(q) for q in pts], fill=255 if on else 0)
    def hole(s, c, r): x, y = s.p(c); r *= s.DOT; s.on(s.mask).ellipse((x - r, y - r, x + r, y + r), fill=0)
    def fill(s, pts, col, rough=None, high=None, metal=None, soft=0):
        P = [s.p(q) for q in pts]
        if soft:
            m = Image.new('L', (s.w, s.h), 0); ImageDraw.Draw(m).polygon(P, fill=255); m = m.filter(ImageFilter.GaussianBlur(soft * s.DOT)); s.col.paste(Image.new('RGB', (s.w, s.h), col), (0, 0), m)
        elif col is not None: s.on(s.col).polygon(P, fill=col)
        for im, v in ((s.rough, rough), (s.high, high), (s.metal, metal)):
            if v is not None: s.on(im).polygon(P, fill=v)
    def line(s, pts, w, col=None, high=None, rough=None, close=False):
        P = [s.p(q) for q in pts] + ([s.p(pts[0])] if close else []); W = max(1, round(w * s.DOT))
        for im, v in ((s.col, col), (s.high, high), (s.rough, rough)):
            if v is not None: s.on(im).line(P, fill=v, width=W, joint='curve')
    def seam(s, pts, w=.006): s.line(pts, w, (18, 16, 15), 60, 200)
    def dot(s, c, r, col=None, high=None, metal=None):
        x, y = s.p(c); r *= s.DOT
        for im, v in ((s.col, col), (s.high, high), (s.metal, metal)):
            if v is not None: s.on(im).ellipse((x - r, y - r, x + r, y + r), fill=v)
    def window(s, pts, frame=.022, glare=.9, tint=(20, 30, 34), at=0):
        """Dark glass in a rubber frame, a little deeper than the panel, with the sky in slanting bands."""
        s.line(pts, frame * 2, (16, 15, 15), 118, 170, close=True); s.fill(pts, tint, 14, 104); m = Image.new('L', (s.w, s.h), 0); ImageDraw.Draw(m).polygon([s.p(q) for q in pts], fill=255); xs, zs = [q[0] for q in pts], [q[1] for q in pts]; b, g = Image.new('L', (s.w, s.h), 0), 0; d = ImageDraw.Draw(b); lo, hi = min(zs), max(zs); L = max(xs) - min(xs); h = hi - lo
        for k, w, v in ((.12, .20, 120), (.40, .05, 90), (.66, .16, 105)): x = min(xs) + (k + at) * L; d.polygon([s.p(q) for q in ((x, lo), (x + w * L, lo), (x + w * L + h * .75, hi), (x + h * .75, hi))], fill=round(v * glare))
        top = Image.fromarray(np.tile(np.linspace(110, 0, s.h)[:, None], (1, s.w)).astype(np.uint8)); b = Image.fromarray((np.asarray(b) * (np.asarray(m) / 255.)).astype(np.uint8)); s.col.paste(Image.new('RGB', (s.w, s.h), (128, 164, 172)), (0, 0), b)
    def net(s, pts, cell=.045, col=(28, 27, 26), w=.006): # a window net
        m = Image.new('L', (s.w, s.h), 0); d = ImageDraw.Draw(m); xs, zs = [q[0] for q in pts], [q[1] for q in pts]
        for k in np.arange(min(xs), max(xs), cell): d.line([s.p((k, min(zs))), s.p((k, max(zs)))], fill=255, width=round(w * s.DOT))
        for k in np.arange(min(zs), max(zs), cell): d.line([s.p((min(xs), k)), s.p((max(xs), k))], fill=255, width=round(w * s.DOT))
        q = Image.new('L', (s.w, s.h), 0); ImageDraw.Draw(q).polygon([s.p(p) for p in pts], fill=255); s.col.paste(Image.new('RGB', (s.w, s.h), col), (0, 0), Image.fromarray(np.minimum(np.asarray(m), np.asarray(q))))
    def splash(s, seed, spots, col, area): # dried mud thrown up behind the wheels: (x, z, size) clouds of drops
        R = random.Random(seed); d = s.on(s.col)
        for x, z, big, n in spots:
            for _ in range(n): a, q = R.uniform(0, 2 * pi), R.random() ** .6 * big; r = .0014 + .0048 * R.random() ** 3; X, Y = s.p((x + q * math.cos(a) * 1.3, z + q * math.sin(a))); r *= s.DOT; d.ellipse((X - r * 1.3, Y - r, X + r * 1.3, Y + r), fill=tuple(round(c * R.uniform(.7, 1.05)) for c in col))
    def text(s, t, at, size, col, font='sc.ttf', turn=0, slant=0):
        f = ImageFont.truetype(os.path.join(FONT, font), round(size * s.DOT)); b = f.getbbox(t); g = Image.new('L', (b[2] - b[0] + 40, b[3] - b[1] + 40), 0); ImageDraw.Draw(g).text((20 - b[0], 20 - b[1]), t, font=f, fill=255)
        if slant: g = g.transform((g.width + round(g.height * slant), g.height), Image.AFFINE, (1, slant, -g.height * slant, 0, 1, 0), Image.BICUBIC)
        g = g.rotate(turn, expand=True, resample=Image.BICUBIC); x, y = s.p(at); s.col.paste(Image.new('RGB', g.size, col), (round(x - g.width / 2), round(y - g.height / 2)), g)
    def skin(s, side, name, round_=.05, step=.012, edge=None, coat=.5, dust=.35, low=.35, flat=None):
        """side(x, z): how far the panel stands from the middle, m. `round_`: radius over which its outline turns inwards; `edge`: a mask image whose outline does so, where arches must not."""
        x0, x1, z0, z1 = s.b; q = 4; a = np.asarray((edge or s.mask).resize((s.w // q, s.h // q), Image.BOX)) > 127; a = np.pad(a, 1); d = ndimage.distance_transform_edt(a)[1:-1, 1:-1] * q / s.DOT
        nx, nz = int((x1 - x0) / step) + 1, int((z1 - z0) / step) + 1; X, Z = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(z0, z1, nz)); near = ndimage.map_coordinates(d, [np.clip((z1 - Z) / (z1 - z0) * (d.shape[0] - 1), 0, d.shape[0] - 1), np.clip((X - x0) / (x1 - x0) * (d.shape[1] - 1), 0, d.shape[1] - 1)], order=1)
        t = np.clip(near / round_, 0, 1); Y = side(X, Z) - round_ * .8 * (1 - np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1))); Y = ndimage.gaussian_filter(Y, .8)
        v = np.stack([X, -Y, Z], 2).reshape(-1, 3); f = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(nz - 1) for i in range(nx - 1)]; o = mesh(v.tolist(), f, None, True); u = o.data.uv_layers.new(); L = np.empty(len(o.data.loops), np.int64); o.data.loops.foreach_get('vertex_index', L); uv = np.stack([(X - x0) / (x1 - x0), (Z - z0) / (z1 - z0)], 2).reshape(-1, 2)[L]; u.data.foreach_set('uv', uv.astype(np.float32).ravel())
        m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']
        def image(im, kind, data): path = f'{TMP}/{name}-{kind}.png'; im.save(path); g = n.new('ShaderNodeTexImage'); g.image = bpy.data.images.load(path, check_existing=False); g.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; g.extension = 'EXTEND'; return g.outputs['Color']
        rg = image(s.rough, 'rough', True); shade(m, image(s.col, 'col', False), None, dust, low, rg); l.new(rg, b.inputs['Roughness']); l.new(image(s.metal, 'metal', True), b.inputs['Metallic']); l.new(image(s.mask, 'mask', True), b.inputs['Alpha'])
        u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = 1; u.inputs['Distance'].default_value = .022; l.new(image(s.high.filter(ImageFilter.GaussianBlur(1.6)), 'high', True), u.inputs['Height']); l.new(u.outputs[0], b.inputs['Normal']); b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .15
        o.data.materials.append(m); return o
def curve(pts, n=14):
    """A smooth line through points (Catmull-Rom); a point written with a third value True is a sharp corner."""
    out = []; P = [p[:2] for p in pts]; K = [len(p) > 2 and p[2] for p in pts]
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]; p0 = P[i - 1] if i and not K[i] else a; p3 = P[i + 2] if i + 2 < len(P) and not K[i + 1] else b
        for j in range(n): t = j / n; out.append(tuple(.5 * (2 * a[k] + (b[k] - p0[k]) * t + (2 * p0[k] - 5 * a[k] + 4 * b[k] - p3[k]) * t * t + (3 * a[k] - p0[k] - 3 * b[k] + p3[k]) * t ** 3) for k in (0, 1)))
    return out + [P[-1]]
def arch(cx, cz, r, a0=0, a1=180, n=40, sq=2.0): # points of a wheel arch from the rear to the front; sq above 2 squares its shoulders
    out = []
    for i in range(n + 1): a = math.radians(a1 + (a0 - a1) * i / n); c, s = math.cos(a), math.sin(a); k = (abs(c) ** sq + abs(s) ** sq) ** (-1 / sq); out.append((cx + r * k * c, cz + r * k * s))
    return out
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------- Seats and a driver, for the open ones ----------
def seat(x, y, z, lean=-.25, m='seat', h=.62): box((x, y, z), (.44, .42, .13), m, (0, -.10, 0), .045); box((x - .24, y, z + h / 2), (.12, .42, h), m, (0, lean, 0), .05); box((x - .24 + math.sin(lean) * h * .62, y, z + h + .09), (.10, .26, .18), m, (0, lean, 0), .04)
def helmet(at, r=.15, col='white', trim='orange', nod=-.10):
    """A full-face helmet: shell with a chin, a wide visor with a dark frame, a stripe over the crown, vents and a chin strap line."""
    X = Matrix.Translation(at) @ Matrix.Rotation(nod, 4, 'Y')
    def form(a, e, g): c = math.cos(a); f = max(0, c); chin = max(0, min(1, (-e - .10) * 2.4)); return X @ Vector((r * g * c * math.cos(e) * (1.09 + .20 * f * chin), r * g * math.sin(a) * math.cos(e) * .90, r * g * math.sin(e) * (1.02 if e > 0 else 1.10)))
    def shell(g, m, keep, nu=220, nv=150, lo=-.98):
        v = [form(2 * pi * i / nu, lo + (pi / 2 - lo) * j / nv, g) for j in range(nv + 1) for i in range(nu)]; f = []
        for j in range(nv):
            for i in range(nu):
                a = (2 * pi * (i + .5) / nu + pi) % (2 * pi) - pi; e = lo + (pi / 2 - lo) * (j + .5) / nv
                if keep(a, e): f.append((j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i))
        if f: mesh(v, f, m, True)
    win = lambda a, e, g=0: abs(a) < 1.40 + g and -.24 - g < e < .40 + g - .13 * abs(a)
    shell(1, col, lambda a, e: True); shell(1.015, 'black', lambda a, e: win(a, e, .08)); shell(1.030, 'visor', win); shell(1.012, trim, lambda a, e: not win(a, e, .08) and .60 < e < .92 - .06 * abs(a)); shell(1.012, 'black', lambda a, e: e < -.86); shell(1.014, 'black', lambda a, e: abs(a) < .55 and -.62 < e < -.45)
    disc(tuple(X @ Vector((-.02 * r, -r * .90, .06 * r))), r * .13, 0, -.012, 'black', 24)
def driver(x, y, z, wx, wz, col='white', trim='orange', suit='suit'):
    """Sits with the hips at x, z; the hands hold the wheel at wx, wz."""
    ball((x - .05, y, z + .30), .17, suit, (.78, 1.05, 1.62)); ball((x - .03, y, z + .55), .075, 'black', (1, 1, 1)); helmet((x + .0, y, z + .72), .142, col, trim)
    for k in (-1, 1): e = (x + (wx - x) * .42, y + k * .24, z + .24); tube([(x - .03, y + k * .19, z + .48), e, (wx - .02, y + k * .15, wz)], .050, suit, .06); ball((wx - .01, y + k * .15, wz + .01), .050, 'black')
    tube([(x, y - .10, z + .02), (x + .34, y - .13, z + .17), (x + .52, y - .13, z - .14)], .075, suit, .08); box((x + .57, y - .13, z - .18), (.25, .10, .09), 'black', (0, .25, 0), .035); tube([(x + .02, y - .15, z + .52), (x - .02, y - .20, z + .2), (x - .06, y - .19, z + .02)], .024, 'red', .05)
    o = lathe([(.150, -.012), (.166, 0), (.150, .012), (.136, 0), (.150, -.012)], 'black', 40); o.matrix_world = Matrix.Translation((wx, y, wz)) @ Matrix.Rotation(-.45, 4, 'Y') @ Matrix.Rotation(pi / 2, 4, 'Z'); rod((wx, y, wz), (wx + .26, y, wz - .10), .016, 'black')

def lining(cx, cz, r, y, a0=-12, a1=192, sq=2.3, down=None): # the dark inside of a wheel arch, as deep as the arch and no wider
    q = arch(cx, cz, r, a0, a1, sq=sq); q = q + ([(q[-1][0], down), (q[0][0], down)] if down is not None else []); plate(q, y, y + .02, 'liner', 0)
