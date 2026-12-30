# The picture for the game's icon: a tube-frame rock crawler of our own design, modelled here and photographed with Cycles.
# pip install bpy fonttools brotli pillow; python tools/icon/crawler.py out.png 1024 72, then python tools/icon/sizes.py out.png
# The letters sc.ttf and st.ttf are Saira Condensed 700 and Saira Stencil One, taken from node_modules/@fontsource and unpacked with fonttools (see sizes.py --letters).
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix, Euler
OUT, SIZE, SAMPLES = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); HERE = os.path.dirname(os.path.abspath(__file__)); rnd = random.Random(7)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = S.collection

# ---------- Materials ----------
def mat(name, col, rough=.5, metal=0, dust=.25, bump=0, scale=18, coat=0, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; p = n['Principled BSDF']; p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal; p.inputs['Coat Weight'].default_value = coat
    if emit: p.inputs['Emission Color'].default_value = (*emit[0], 1); p.inputs['Emission Strength'].default_value = emit[1]
    # dust lies on what looks up, and in patches
    g = n.new('ShaderNodeNewGeometry'); s = n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Normal'], s.inputs[0]); t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 7; t.inputs['Detail'].default_value = 8; c = n.new('ShaderNodeTexCoord'); l.new(c.outputs['Object'], t.inputs['Vector'])
    a = n.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; l.new(s.outputs['Z'], a.inputs[0]); a.inputs[1].default_value = .35; a.inputs[2].default_value = .1; b = n.new('ShaderNodeMath'); b.operation = 'ADD'; l.new(a.outputs[0], b.inputs[0]); l.new(t.outputs['Fac'], b.inputs[1]); r = n.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .55; r.inputs['From Max'].default_value = 1.0; r.inputs['To Max'].default_value = min(1, dust * 2); l.new(b.outputs[0], r.inputs['Value'])
    x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; l.new(r.outputs[0], x.inputs['Factor']); x.inputs['A'].default_value = (*col, 1); x.inputs['B'].default_value = (.46, .27, .15, 1); l.new(x.outputs['Result'], p.inputs['Base Color'])
    if bump: q = n.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = 10; l.new(c.outputs['Object'], q.inputs['Vector']); u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .02; l.new(q.outputs['Fac'], u.inputs['Height']); l.new(u.outputs[0], p.inputs['Normal'])
    return m
RUBBER, TUBE, ALU, STEEL = mat('rubber', (.018, .017, .016), .85, dust=.42, bump=.3, scale=60), mat('tube', (.045, .048, .055), .38, .5, .22), mat('alu', (.72, .72, .74), .28, 1, .12), mat('steel', (.28, .28, .3), .35, 1, .3)
YELLOW, BLUE, NAVY, WHITE, RED, BLACK = mat('yellow', (.86, .43, .02), .35, dust=.2, coat=.4), mat('blue', (.03, .25, .62), .35, dust=.2, coat=.4), mat('navy', (.012, .035, .11), .4, dust=.2, coat=.4), mat('white', (.8, .78, .73), .4, dust=.25, coat=.3), mat('red', (.62, .03, .015), .4, dust=.15, coat=.3), mat('black', (.012, .012, .013), .55, dust=.2)
LAMP, AMBER, VISOR = mat('lamp', (1, .1, .02), .3, dust=0, emit=((1, .08, .01), 7)), mat('amber', (1, .5, .05), .3, dust=0, emit=((1, .42, .04), 6)), mat('visor', (.01, .012, .02), .08, .2, .05, coat=1)

# ---------- Tools ----------
def put(o, m, smooth=False):
    if o.name not in C.objects: C.objects.link(o)
    if m: o.data.materials.append(m)
    if smooth and o.type == 'MESH':
        for f in o.data.polygons: f.use_smooth = True
    return o
def mesh(name, verts, faces, m, smooth=False): d = bpy.data.meshes.new(name); d.from_pydata([tuple(v) for v in verts], [], faces); d.update(); return put(bpy.data.objects.new(name, d), m, smooth)
def tube(pts, r=.024, m=TUBE, bend=.0):
    c = bpy.data.curves.new('t', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 4; c.use_fill_caps = True; s = c.splines.new('POLY'); s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    o = put(bpy.data.objects.new('t', c), m)
    for q in pts[1:-1]: ball(q, r * 1.0, m)
    return o
def ball(at, r, m, sc=(1, 1, 1)): d = bpy.data.meshes.new('b'); b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=28, v_segments=16, radius=r); b.to_mesh(d); b.free(); o = put(bpy.data.objects.new('b', d), m, True); o.location = at; o.scale = sc; return o
def both(pts, r=.024, m=TUBE):
    for k in (1, -1): tube([(x, y * k, z) for x, y, z in pts], r, m)
def lathe(prof, m, n=72, name='l'):  # profile (radius, across) turned round the Y axis
    v, f, k = [], [], len(prof)
    for i in range(n):
        a = 2 * math.pi * i / n; v += [(r * math.cos(a), y, r * math.sin(a)) for r, y in prof]
    for i in range(n):
        for j in range(k - 1): f.append((i * k + j, i * k + j + 1, (i + 1) % n * k + j + 1, (i + 1) % n * k + j))
    return mesh(name, v, f, m, True)
def slab(pts, t, m, bev=.008):  # flat plate from 3D points, thickness t along its normal
    n = (Vector(pts[1]) - Vector(pts[0])).cross(Vector(pts[2]) - Vector(pts[0])).normalized() * t; k = len(pts); v = [Vector(p) for p in pts] + [Vector(p) + n for p in pts]
    o = mesh('s', v, [tuple(range(k))[::-1], tuple(range(k, 2 * k))] + [(i, (i + 1) % k, (i + 1) % k + k, i + k) for i in range(k)], m)
    if bev: b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 3
    return o
def box(at, size, m, rot=(0, 0, 0), bev=.012):
    d = bpy.data.meshes.new('x'); b = bmesh.new(); bmesh.ops.create_cube(b, size=1); bmesh.ops.scale(b, vec=size, verts=b.verts); b.to_mesh(d); b.free(); o = put(bpy.data.objects.new('x', d), m); o.location = at; o.rotation_euler = rot
    if bev: q = o.modifiers.new('b', 'BEVEL'); q.width = bev; q.segments = 3
    return o
def rod(a, b, r, m): return tube([a, b], r, m)
def coil(a, b, R=.055, r=.0105, n=9, m=RED):
    a, b = Vector(a), Vector(b); d = b - a; q = d.to_track_quat('Z', 'Y'); pts = []
    for i in range(n * 16 + 1): w = i / 16 * 2 * math.pi; pts.append(a + q @ Vector((R * math.cos(w), R * math.sin(w), d.length * i / (n * 16))))
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 3; s = c.splines.new('POLY'); s.points.add(len(pts) - 1)
    for p, x in zip(s.points, pts): p.co = (*x, 1)
    put(bpy.data.objects.new('c', c), m); rod(a, a + d * .55, .036, ALU); rod(a, b, .017, STEEL)
def words(text, at, size, m, rot, font='sc.ttf', depth=.004, shear=0):
    c = bpy.data.curves.new('w', 'FONT'); c.body = text; c.font = bpy.data.fonts.load(os.path.join(HERE, font)); c.size = size; c.extrude = depth; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.shear = shear; o = put(bpy.data.objects.new('w', c), m); o.location = at; o.rotation_euler = rot; return o

# ---------- Wheel: 42 inch, own block tread, ring-bolted rim ----------
R, W = .535, .185
def wheel():
    before = set(C.objects)
    side = [(R * .47, W * .80), (R * .50, W * .93), (R * .60, W * 1.06), (R * .72, W * 1.10), (R * .84, W * 1.04), (R * .92, W * .93), (R * .945, W * .80), (R * .95, W * .4)]
    lathe([(r, -y) for r, y in side] + [(r, y) for r, y in side[::-1]], RUBBER, 96)
    v, f = [], []
    def lug(a, y0, y1, w, r0, r1, skew):  # a block of the tread between two heights
        k = len(v)
        for r, g in ((r0, 1.12), (r1, .92)):
            for y, da in ((y0, 0), (y1, skew)):
                for s in (-1, 1): q = a + da + s * w * g / 2; v.append((r * math.cos(q), y, r * math.sin(q)))
        f.extend([(k, k + 1, k + 3, k + 2), (k + 4, k + 6, k + 7, k + 5), (k, k + 4, k + 5, k + 1), (k + 2, k + 3, k + 7, k + 6), (k, k + 2, k + 6, k + 4), (k + 1, k + 5, k + 7, k + 3)])
    n = 26; p = 2 * math.pi / n
    for i in range(n):
        a = i * p; long = i % 2
        for s in (1, -1):
            o = 0 if s > 0 else p / 2; lug(a + o, s * W * .48, s * W * .99, p * .60, R * .93, R * 1.0, s * p * .10); lug(a + o + p * .5, s * W * .05, s * W * .42, p * .55, R * .93, R * .995, s * p * .38)
            y = s * W * 1.03; k = len(v)  # shoulder: the block comes down the side
            for r, yy, g in ((R * .985, s * W * .97, .60), (R * (.80 if long else .85), s * W * 1.09, .42)):
                for out in (0, .017):
                    for t in (-1, 1): q = a + o + s * p * .10 + t * p * g / 2; v.append((r * math.cos(q), yy + s * out, r * math.sin(q)))
            f.extend([(k + 2, k + 3, k + 7, k + 6), (k, k + 2, k + 6, k + 4), (k + 1, k + 5, k + 7, k + 3), (k + 4, k + 6, k + 7, k + 5), (k, k + 1, k + 3, k + 2)])
    t = mesh('tread', v, f, RUBBER); b = t.modifiers.new('b', 'BEVEL'); b.width = .004; b.segments = 2
    for s in (-1, 1): lathe([(R * .40, s * W * .5), (R * .43, s * W * .84), (R * .495, s * W * .97), (R * .515, s * W * .90), (R * .50, s * W * .80)], ALU if s < 0 else STEEL, 72)
    lathe([(R * .43, -W * .84), (R * .40, -W * .3), (R * .39, W * .6)], ALU, 72); ring = lathe([(R * .435, -W * .985), (R * .435, -W * 1.03), (R * .52, -W * 1.03), (R * .52, -W * .95)], WHITE, 72)
    for i in range(24): a = i / 24 * 2 * math.pi; q = R * .478; rod((q * math.cos(a), -W * 1.0, q * math.sin(a)), (q * math.cos(a), -W * 1.075, q * math.sin(a)), .0085, STEEL)
    for i in range(8):  # spokes
        a = i / 8 * 2 * math.pi; q = lambda r, da, y: (r * math.cos(a + da), y, r * math.sin(a + da)); slab([q(R * .15, -.36, -W * .42), q(R * .42, -.10, -W * .66), q(R * .42, .10, -W * .66), q(R * .15, .36, -W * .42)], .02, ALU, .006); slab([q(R * .36, .12, -W * .62), q(R * .42, .10, -W * .66), q(R * .42, .68, -W * .66), q(R * .36, .66, -W * .62)], .02, ALU, .004)
    lathe([(.0, -W * .62), (R * .11, -W * .62), (R * .14, -W * .5), (R * .19, -W * .42), (R * .19, W * .2)], BLACK, 40); rod((0, -W * .6, 0), (0, -W * .8, 0), .03, RED)
    for i in range(6): a = i / 6 * 2 * math.pi + .2; rod((R * .155 * math.cos(a), -W * .4, R * .155 * math.sin(a)), (R * .155 * math.cos(a), -W * .54, R * .155 * math.sin(a)), .010, STEEL)
    lathe([(.02, W * .1), (R * .33, W * .1), (R * .33, W * .2), (.02, W * .2)], STEEL, 48)
    g = bpy.data.collections.new('wheel')
    for o in set(C.objects) - before: C.objects.unlink(o); g.objects.link(o)
    return g
WHEEL = wheel()
def place(at, spin=0, turn=0, flip=False, tilt=None):
    e = bpy.data.objects.new('w', None); e.instance_type = 'COLLECTION'; e.instance_collection = WHEEL; C.objects.link(e); m = Matrix.Rotation(turn, 4, 'Z') @ (tilt or Matrix()) @ Matrix.Rotation(math.pi if flip else 0, 4, 'Z') @ Matrix.Rotation(spin, 4, 'Y'); e.matrix_world = Matrix.Translation(at) @ m
AX, T = 1.48, .93
place((AX, -T, R), .2, math.radians(-7)); place((AX, T, R + .04), .5, math.radians(-7), True); place((-AX, -T, R + .02), .9); place((-AX, T, R + .16), .3, 0, True)
place((-2.18, .10, 1.50), .4, math.radians(12), False, Matrix.Rotation(math.radians(-62), 4, 'X') @ Matrix.Rotation(math.radians(14), 4, 'Y'))

# ---------- Axles, links, dampers ----------
for x, dz in ((AX, .02), (-AX, .09)):
    rod((x, -T + .1, R + dz - .04), (x, T - .1, R + dz + .06), .055, BLACK); ball((x, .12, R + dz + .01), .17, BLACK, (1, .9, 1))
for k in (-1, 1):
    rod((AX - .06, k * .55, R + .02), (.42, k * .30, .66), .030, ALU); rod((-AX + .06, k * .58, R + .04), (-.42, k * .34, .66), .034, ALU); rod((AX, k * .3, R + .15), (.55, k * .2, .86), .022, STEEL); rod((-AX, k * .3, R + .2), (-.6, k * .2, .92), .022, STEEL)
    coil((AX - .20, k * .50, 1.36), (AX - .02, k * .60, R + .08)); coil((-AX + .34, k * .52, 1.42), (-AX + .10, k * .62, R + .10)); rod((AX + .02, k * .48, 1.36), (AX + .12, k * .60, R + .10), .034, ALU); rod((-AX + .56, k * .50, 1.42), (-AX + .24, k * .62, R + .10), .040, ALU); rod((AX + .02, k * .48, 1.36), (AX + .07, k * .54, 1.02), .042, BLUE); rod((-AX + .56, k * .50, 1.42), (-AX + .42, k * .55, 1.06), .048, BLUE); rod((-AX + .70, k * .47, 1.44), (-AX + .60, k * .50, 1.10), .03, YELLOW)

# ---------- Frame ----------
H = .60; top = 2.03
both([(-.70, H, .70), (.86, H, .70), (1.02, H - .06, .86), (1.06, H - .06, 1.34)], .026); both([(-.70, H, .70), (-.74, H, 1.36), (-1.80, .46, 1.38), (-1.82, .40, 1.05), (-.95, H - .08, .92), (-.70, H, .70)], .026)
both([(-.74, H, 1.36), (.80, H, 1.32), (1.06, H - .06, 1.34), (1.86, .40, 1.26), (1.92, .36, 1.02), (1.06, H - .06, .92)], .026)
both([(-.74, H, 1.36), (-.62, .50, top), (.24, .48, top - .05), (.86, H, 1.33)], .028); both([(-.62, .50, top), (-1.42, .47, 1.40)], .026); both([(-.06, .49, top - .03), (.02, H, 1.34)], .022); both([(.24, .48, top - .05), (.52, H, 1.33)], .018); both([(-.74, H, 1.36), (-1.12, .48, 1.70)], .02)
for x, y, z in ((-.62, .50, top), (.24, .48, top - .05), (-.74, H, 1.36), (.86, H, 1.33), (1.86, .40, 1.26), (1.92, .36, 1.02), (-1.80, .46, 1.38), (-1.82, .40, 1.05), (-1.12, .48, 1.70)): tube([(x, -y, z), (x, y, z)], .024)
tube([(-.62, -.5, top), (-.74, H, 1.36)], .02); both([(-1.8, .46, 1.38), (-.95, H - .08, .92)], .02); both([(1.06, H - .06, 1.34), (1.92, .36, 1.02)], .02)
both([(-1.80, .46, 1.38), (-2.10, .34, 1.36), (-2.34, .20, 1.30)], .022); both([(1.86, .40, 1.26), (2.02, .30, 1.20), (2.05, .26, 1.0)], .024); tube([(2.05, -.30, 1.10), (2.05, .30, 1.10)], .026); box((1.98, 0, 1.06), (.16, .34, .13), BLACK); tube([(2.05, -.08, 1.05), (2.16, -.08, .99)], .014, RED)
slab([(-.72, -.55, .66), (.90, -.55, .66), (.90, .55, .66), (-.72, .55, .66)], .02, ALU)  # belly
slab([(-.70, -.54, top + .035), (.26, -.52, top - .015), (.26, .52, top - .015), (-.70, .54, top + .035)], .022, WHITE, .01)  # roof
for i in range(6): o = lathe([(.0, 0), (.045, 0)], BLACK, 24); o.matrix_world = Matrix.Translation((-.62, -.40 + i * .16, top + .066)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
for i in range(12): box((-.70, -.42 + i * .076, top - .02), (.03, .066, .035), AMBER if 3 < i < 8 else LAMP, bev=.006)
rod((.02, .1, top), (.02, .1, top + .07), .014, BLACK); tube([(.02, .1, top + .07), (.0, .1, top + .5), (-.04, .1, top + .72)], .0045, BLACK)

# ---------- Bodywork: our own colours and the name of the game ----------
def door(k):
    y = k * (H + .035); q = lambda x, z: (x, y, z); s = lambda P, m, t: slab([q(*p) for p in (P if k < 0 else P[::-1])], t, m, .006)
    s([(-.66, 1.32), (-.62, .80), (-.50, .72), (.88, .72), (.94, .84), (.90, 1.29)], NAVY, .014)
    s([(-.645, 1.305), (-.632, 1.10), (.20, 1.14), (.26, 1.06), (.915, 1.09), (.888, 1.278)], YELLOW, .020); s([(-.615, .86), (-.605, .81), (-.49, .735), (.87, .735), (.925, .845), (.918, .90), (.30, .87), (.22, .93)], BLUE, .020); s([(.42, 1.20), (.44, 1.13), (.905, 1.15), (.90, 1.22)], BLUE, .024)
    r = (math.pi / 2, 0, 0) if k < 0 else (math.pi / 2, 0, math.pi); f = k * .026
    words('RED CLAY', (.13, y + f, 1.045), .225, WHITE, r, depth=.004, shear=.18); words('RUN 2D', (.42, y + f, .83), .105, YELLOW, r, depth=.004, shear=.18)
door(-1); door(1)
slab([(.90, -.52, 1.36), (1.84, -.38, 1.29), (1.84, .38, 1.29), (.90, .52, 1.36)], .018, YELLOW, .01); slab([(.90, -.16, 1.382), (1.84, -.12, 1.312), (1.84, .12, 1.312), (.90, .16, 1.382)], .006, BLUE, 0); slab([(1.35, -.448, 1.348), (1.84, -.378, 1.312), (1.84, -.13, 1.312), (1.35, -.14, 1.348)], .006, WHITE, 0)
slab([(-1.14, -.62, 1.62), (-1.14, -.62, 1.34), (-.80, -.62, 1.34), (-.80, -.62, 1.62)], .012, WHITE); words('4L', (-.97, -.634, 1.48), .27, BLACK, (math.pi / 2, 0, 0), 'st.ttf')

# A full-face helmet: shell, chin bar, a visor that wraps round the front, and a stripe; `yaw` turns the head
def helmet(at, r, yaw):
    M = Matrix.Translation(at) @ Matrix.Rotation(yaw, 4, 'Z')
    def shell(grow, m, keep, nu=96, nv=64):
        v, f = [], []; form = lambda a, e: Vector((r * grow * math.cos(a) * math.cos(e) * (1.10 + .13 * max(0, math.cos(a)) * max(0, min(1, (-e - .05) * 2.2))), r * grow * math.sin(a) * math.cos(e) * .90, r * grow * math.sin(e) * (1.0 if e > 0 else 1.12)))
        for j in range(nv + 1):
            for i in range(nu): v.append(M @ form(2 * math.pi * i / nu, -1.05 + (math.pi / 2 + 1.05) * j / nv))
        for j in range(nv):
            for i in range(nu):
                a = (2 * math.pi * (i + .5) / nu + math.pi) % (2 * math.pi) - math.pi; e = -1.05 + (math.pi / 2 + 1.05) * (j + .5) / nv
                if keep(a, e): f.append((j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i))
        mesh('helmet', v, f, m, True)
    window = lambda a, e, g=0: abs(a) < 1.42 + g and -.20 - g < e < .40 + g - .10 * abs(a)
    shell(1.0, WHITE, lambda a, e: True); shell(1.012, BLACK, lambda a, e: window(a, e, .07)); shell(1.022, VISOR, window)
    shell(1.010, BLUE, lambda a, e: not window(a, e, .07) and .55 < e < .80); shell(1.010, YELLOW, lambda a, e: not window(a, e, .07) and .86 < e < .98); shell(1.010, BLACK, lambda a, e: abs(a) < .5 and -.62 < e < -.45)

# ---------- Inside: seats, driver, engine, fans ----------
for y in (-.26, .26):
    box((-.30, y, 1.02), (.46, .42, .14), BLACK, bev=.04); box((-.50, y, 1.34), (.13, .42, .62), BLACK, (0, -.18, 0), .05); box((-.56, y, 1.70), (.11, .26, .20), BLACK, (0, -.18, 0), .04)
D = -.26; ball((-.33, D, 1.36), .20, NAVY, (.85, 1, 1.35)); helmet((-.27, D, 1.75), .155, math.radians(-24)); tube([(-.30, D - .17, 1.52), (-.06, D - .20, 1.32), (.20, D - .06, 1.44)], .052, NAVY); tube([(-.24, D - .14, 1.56), (-.40, D - .10, 1.20)], .022, RED); ball((.20, D - .06, 1.44), .06, BLACK)
o = lathe([(.150, -.012), (.168, 0), (.150, .012), (.135, 0), (.150, -.012)], BLACK, 40); o.matrix_world = Matrix.Translation((.24, D, 1.44)) @ Matrix.Rotation(math.radians(68), 4, 'Z') @ Matrix.Rotation(math.radians(20), 4, 'X')
box((.66, 0, 1.22), (.32, 1.0, .26), BLACK, bev=.04); box((-1.12, 0, 1.16), (.58, .50, .46), BLACK, bev=.05); box((-1.12, 0, 1.42), (.48, .34, .10), STEEL, bev=.03)
for k in (-1, 1): box((-1.12, k * .22, 1.34), (.52, .14, .10), RED, (k * .5, 0, 0), .03)
rod((-1.38, -.34, 1.50), (-1.02, -.44, 1.58), .062, ALU); rod((-1.02, -.44, 1.58), (-1.0, -.445, 1.585), .072, BLUE)
box((-.86, 0, 1.70), (.07, .84, .46), BLACK, (0, .18, 0), .02)
for y in (-.22, .22):
    o = lathe([(.185, -.02), (.198, -.02), (.198, .02), (.185, .02)], STEEL, 40); M = Matrix.Translation((-.92, y, 1.71)) @ Matrix.Rotation(.18, 4, 'Y') @ Matrix.Rotation(math.pi / 2, 4, 'Z'); o.matrix_world = M
    for i in range(7): a = i / 7 * 2 * math.pi; b = slab([(.03, 0, -.02), (.18, .02, -.05), (.18, -.02, .05), (.03, 0, .02)], .004, STEEL, 0); b.matrix_world = M @ Matrix.Rotation(a, 4, 'Y')
rod((-.70, -.60, 1.42), (-.665, -.575, 1.70), .050, RED); rod((-.665, -.575, 1.70), (-.66, -.57, 1.75), .020, BLACK); rod((-.697, -.601, 1.45), (-.690, -.596, 1.50), .052, YELLOW)
for k in range(3): ball((-1.62, -.20 + k * .2, 1.46), .13, mat(f'bag{k}', (.05, .055, .06), .95, bump=.6, scale=9), (1.1, .9, .7))
for y in (-.28, .28): o = lathe([(.0, 0), (.055, 0), (.062, -.04), (.03, -.07)], BLACK, 32); o.matrix_world = Matrix.Translation((1.99, y, 1.28)) @ Matrix.Rotation(math.pi / 2, 4, 'Z'); o = lathe([(.0, -.004), (.049, -.004)], mat(f'l{y}', (1, .9, .6), .2, dust=0, emit=((1, .8, .45), 2)), 32); o.matrix_world = Matrix.Translation((1.995, y, 1.28)) @ Matrix.Rotation(math.pi / 2, 4, 'Z')

# ---------- Ground, rocks, hill ----------
def earth(name, a, b, bump, rough=.95):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; p = n['Principled BSDF']; p.inputs['Roughness'].default_value = rough; p.inputs['Specular IOR Level'].default_value = .2; c = n.new('ShaderNodeTexCoord'); t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 2.2; t.inputs['Detail'].default_value = 14; t.inputs['Roughness'].default_value = .68; l.new(c.outputs['Object'], t.inputs['Vector']); r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .36; r.color_ramp.elements[1].position = .66; r.color_ramp.elements[0].color = (*a, 1); r.color_ramp.elements[1].color = (*b, 1); l.new(t.outputs['Fac'], r.inputs[0]); l.new(r.outputs[0], p.inputs['Base Color'])
    q = n.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = 9; q.inputs['Detail'].default_value = 15; q.inputs['Roughness'].default_value = .72; l.new(c.outputs['Object'], q.inputs['Vector']); u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .08; l.new(q.outputs['Fac'], u.inputs['Height']); l.new(u.outputs[0], p.inputs['Normal']); return m
SOIL, ROCK, HILL = earth('soil', (.13, .045, .02), (.42, .17, .075), .8), earth('rock', (.045, .02, .014), (.23, .095, .055), 1.0, .85), earth('hill', (.20, .075, .035), (.46, .21, .10), 1.0)
def tex(kind, size, depth=6): t = bpy.data.textures.new(kind, kind); t.noise_scale = size; t.noise_depth = depth; return t
def rough(o, size, amount, depth=6, kind='CLOUDS'): d = o.modifiers.new('d', 'DISPLACE'); d.texture = tex(kind, size, depth); d.strength = amount; d.mid_level = .5; d.texture_coords = 'GLOBAL'
def grid(sx, sy, n, at, m, fn): 
    v = [(at[0] + (i / n - .5) * sx, at[1] + (j / n - .5) * sy, 0) for j in range(n + 1) for i in range(n + 1)]; v = [(x, y, fn(x, y)) for x, y, _ in v]; return mesh('g', v, [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)], m, True)
g = grid(24, 16, 320, (0, 1.5, 0), SOIL, lambda x, y: -.02 + .02 * math.sin(x * 2 + y)); rough(g, .35, .10, 6); 
def hill(x, y): d = max(0, y - 6 - .15 * x); h = 11.5 * (1 / (1 + math.exp((x + 1.2 - .15 * y) / 3.6))); return min(1, d / 9) * h - .3
g = grid(60, 34, 300, (4, 22, 0), HILL, hill); rough(g, 3, 2.2, 8); rough(g, .8, .45, 6)
def rock(at, r, sc, seed, m=ROCK):
    d = bpy.data.meshes.new('r'); b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=6 if r > .3 else 3, radius=r); q = random.Random(seed)
    for _ in range(16 if r > .3 else 8):  # broken faces
        n = Vector((q.gauss(0, 1), q.gauss(0, 1), q.gauss(0, 1) + .3)).normalized(); c = r * q.uniform(.62, .9)
        for v in b.verts: e = v.co.dot(n) - c; v.co -= n * max(0, e)
    b.to_mesh(d); b.free(); o = put(bpy.data.objects.new('r', d), m); o.location = at; o.scale = sc; o.rotation_euler = (q.uniform(0, 6), q.uniform(-.3, .3), q.uniform(0, 6))
    if r > .3: rough(o, .3, .09, 7)
    return o
rock((-3.15, -2.9, -.20), 1.0, (1.25, .9, .62), 3); rock((-2.05, -3.0, -.26), .62, (1.2, .9, .72), 5); rock((-3.9, -2.0, -.05), .8, (1, 1, .8), 8); rock((-1.15, -3.1, -.22), .42, (1.3, .9, .7), 9); rock((-2.9, -1.9, -.05), .42, (1.2, .9, .8), 21); rock((1.9, -3.2, -.24), .45, (1.4, .8, .7), 12)
for i in range(330): r = .016 + .075 * rnd.random() ** 4; rock((rnd.uniform(-4, 4.5), rnd.uniform(-3.2, 4), r * .3), r, (1.2, 1, .7), i, ROCK if i % 3 else SOIL)

# ---------- Dust: soft sheets that the low sun shines through ----------
def dust(at, w, h, a, seed, turn=0):
    m = bpy.data.materials.new('dust'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear(); out = n.new('ShaderNodeOutputMaterial'); mix = n.new('ShaderNodeMixShader'); tr = n.new('ShaderNodeBsdfTransparent'); add = n.new('ShaderNodeAddShader'); em = n.new('ShaderNodeEmission'); em.inputs[0].default_value = (1, .62, .32, 1); em.inputs[1].default_value = .55; di = n.new('ShaderNodeBsdfTranslucent'); di.inputs[0].default_value = (.85, .56, .33, 1); l.new(em.outputs[0], add.inputs[0]); l.new(di.outputs[0], add.inputs[1])
    c = n.new('ShaderNodeTexCoord'); g = n.new('ShaderNodeTexGradient'); g.gradient_type = 'SPHERICAL'; mp = n.new('ShaderNodeMapping'); mp.inputs['Location'].default_value = (-1, -1, 0); mp.inputs['Scale'].default_value = (2, 2, 0); l.new(c.outputs['UV'], mp.inputs[0]); l.new(mp.outputs[0], g.inputs[0]); t = n.new('ShaderNodeTexNoise'); t.noise_dimensions = '4D'; t.inputs['W'].default_value = seed; t.inputs['Scale'].default_value = 3.2; t.inputs['Detail'].default_value = 9; t.inputs['Roughness'].default_value = .56; t.inputs['Distortion'].default_value = .5; l.new(c.outputs['UV'], t.inputs['Vector']); r = n.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .36; r.inputs['From Max'].default_value = .72; l.new(t.outputs['Fac'], r.inputs['Value']); s = n.new('ShaderNodeMapRange'); s.interpolation_type = 'SMOOTHSTEP'; s.inputs['From Max'].default_value = .75; l.new(g.outputs['Fac'], s.inputs['Value']); k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; l.new(r.outputs[0], k.inputs[0]); l.new(s.outputs[0], k.inputs[1]); q = n.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; q.inputs[1].default_value = a; l.new(k.outputs[0], q.inputs[0]); l.new(q.outputs[0], mix.inputs[0]); l.new(tr.outputs[0], mix.inputs[1]); l.new(add.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], out.inputs[0])
    o = mesh('d', [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [(0, 1, 2, 3)], m); u = o.data.uv_layers.new()
    for i, x in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): u.data[i].uv = x
    o.location = at; o.rotation_euler = (0, turn, AZ); o.visible_shadow = False; return o
AZ = -math.radians(29)
dust((-3.0, .9, .9), 4.6, 3.2, .85, 1); dust((-2.6, 2.6, 1.5), 7, 4.6, .8, 2); dust((-1.0, 1.7, .55), 5, 2.0, .8, 3); dust((1.0, 1.9, .5), 5, 1.7, .7, 4); dust((.2, -.35, .25), 3.6, 1.1, .75, 5); dust((-2.75, -1.30, .42), 2.6, 1.9, .95, 6); dust((-2.2, -.5, .5), 2.6, 1.7, .8, 16); dust((.75, -.9, .16), 2.0, .8, .75, 17); dust((2.0, -1.35, .06), 1.8, .5, .5, 7); dust((-4, 6, 3), 13, 8, .75, 8); dust((3, 6, 1.0), 12, 2.6, .5, 9)

# ---------- Light and camera ----------
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links; c = n.new('ShaderNodeTexCoord'); s = n.new('ShaderNodeSeparateXYZ'); l.new(c.outputs['Generated'], s.inputs[0]); r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = 0; e[0].color = (1, .66, .36, 1); e[1].position = .55; e[1].color = (.16, .40, .74, 1); q = e.new(.05); q.color = (1, .80, .56, 1); q = e.new(.15); q.color = (.34, .58, .82, 1); l.new(s.outputs['Z'], r.inputs[0]); l.new(r.outputs[0], n['Background'].inputs[0]); n['Background'].inputs[1].default_value = .85
def sun(az, el, power, col, soft): d = bpy.data.lights.new('s', 'SUN'); d.energy = power; d.color = col; d.angle = math.radians(soft); o = bpy.data.objects.new('s', d); C.objects.link(o); v = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))); o.rotation_euler = v.to_track_quat('Z', 'Y').to_euler()
sun(math.radians(58), math.radians(26), 6.0, (1, .70, .40), 1.2); sun(math.radians(-62), math.radians(38), 3.0, (1, .90, .78), 8)
cam = bpy.data.cameras.new('c'); cam.lens = 85; cam.sensor_width = 36; o = bpy.data.objects.new('c', cam); C.objects.link(o); at = Vector((-.20, 0, 1.08)); away = Vector((-math.sin(math.radians(29)), -math.cos(math.radians(29)), math.tan(math.radians(7)))).normalized(); o.location = at + away * 12.75; o.rotation_euler = away.to_track_quat('Z', 'Y').to_euler(); S.camera = o; cam.dof.use_dof = True; cam.dof.focus_distance = 12.0; cam.dof.aperture_fstop = 1.6
S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = SAMPLES; S.cycles.use_denoising = True; S.cycles.max_bounces = 6; S.cycles.transparent_max_bounces = 24; S.render.threads_mode = 'AUTO'
S.render.resolution_x = S.render.resolution_y = SIZE; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - High Contrast'; S.view_settings.exposure = .45; S.render.filepath = os.path.abspath(OUT); 
if len(sys.argv) > 4: S.render.use_border = True; S.render.border_min_x, S.render.border_min_y, S.render.border_max_x, S.render.border_max_y = map(float, sys.argv[4:8])  # only a part of the picture, from the lower left
bpy.ops.render.render(write_still=True)
