"""The four drawn lands, out of the owner's drawings in tools/art/lands (one SVG per land).

    python3 -I tools/art/drawn.py [out-dir] [data-file]       needs rsvg-convert, Pillow and numpy

For every land it makes three pictures and writes where things lie in them to src/data/lands.json:
  <land>-back    clouds, ridges and trees, one row each; every row repeats sideways
  <land>-earth   what lies in the earth: layers and buried stones, without the colour of the earth; repeats both ways
  <land>-road    one row for each kind of ground along the road (ROWS), and below them the plants, stones and logs

Besides it turns the two drawings in tools/art/broken into broken-axle and broken-shaft: what hangs at a wheel of any vehicle whose axle has snapped.

The road rows for mud, soft ground, rock, ice and boards are not in the drawings. They are drawn here, with the same strokes and colours.
"""
import json, math, random, subprocess, sys, xml.etree.ElementTree as ET
from io import BytesIO
import numpy as np
from PIL import Image

HERE = __file__.rsplit('/', 1)[0]
OUT = sys.argv[1] if len(sys.argv) > 1 else HERE + '/../../public/art'
DATA = sys.argv[2] if len(sys.argv) > 2 else HERE + '/../../src/data/lands.json'
NS = '{http://www.w3.org/2000/svg}'
ET.register_namespace('', NS[1:-1])
W, GROUND = 2400, 860           # width of a drawing, and the height of its ground line
BACK, FINE = 0.75, 2048 / W     # size of the backdrop and of the ground in the game's pictures, against the drawing
PAD = 6                         # empty pixels between two rows, so that small versions do not mix them

# Dark line, body, middle and light colour of the stones of each land; they are the colours of its earth too
LANDS = {
    'jungle': dict(ink='#4a261e', body='#88432e', mid='#ca6738', light='#ef9857',
        back=[('far', 'far-ridges', 0, 10, None), ('trees', 'near-ridges', 0, 47, None), ('wood', 'near-ridges', 47, 98, '#35675d'), ('front', 'near-ridges', 98, 999, '#234a46')],
        mud=('#5a3024', '#472219', '#7d4a35', '#c8a183'), soft=('#ef9857', '#ca6738', '#f8bb80'), rock=('#5b4337', '#a08468', '#c6aa85', '#ebd6ad'), pieces=dict(tuft=[0, 4, 5, 7, 12, 14], stone=[2, 13, 15], low=[])),
    'desert': dict(ink='#80442c', body='#be7341', mid='#eaa95c', light='#ffda88',
        back=[('far', 'far-ridges', 0, 4, None), ('dunes', 'far-ridges', 4, 99, None), ('middle', 'near-ridges', 0, 5, None), ('front', 'near-ridges', 5, 99, None)],
        mud=('#8a5a38', '#6d4229', '#a87449', '#f0d3a0'), soft=('#ffdf98', '#f3bd70', '#fff2c4'), rock=('#80442c', '#b98d63', '#dcb98a', '#fdeac0'), pieces=dict(tuft=[0, 4, 7, 10, 12, 18], stone=[2, 9, 15], low=[])),
    'snow': dict(ink='#293951', body='#527997', mid='#adcede', light='#fffefa',
        back=[('far', 'far-ridges', 0, 99, None), ('peaks', 'near-ridges', 0, 12, None), ('wood', 'near-ridges', 12, 63, '#576d8c'), ('front', 'near-ridges', 63, 999, '#354d66')],
        mud=('#4b5e70', '#38495b', '#6c8294', '#dbe9ef'), soft=('#fffefa', '#cfe3ec', '#ffffff'), rock=('#293951', '#6d86a0', '#a3b8c9', '#f4f8f8'), pieces=dict(tuft=[], stone=[3, 7, 12], low=[0, 6, 9, 16, 20])),
    'canyon': dict(ink='#5e2421', body='#983620', mid='#d9592e', light='#ff9960',
        back=[('far', 'far-ridges', 0, 99, None), ('mesas', 'near-ridges', 0, 11, None), ('front', 'near-ridges', 11, 99, None)],
        mud=('#7a3322', '#5e2421', '#9c4a31', '#ecb48c'), soft=('#ff9960', '#e9743f', '#ffc08c'), rock=('#6d2f25', '#c98663', '#e8ae86', '#ffdcb4'), pieces=dict(tuft=[2, 3, 10, 11, 15, 18], stone=[5, 8, 16], low=[])),
}
ICE = dict(body='#8fd3ee', deep='#5aa9d2', light='#d8f5ff', ink='#2d5f86')
WOOD = dict(ink='#3d2417', body='#a8703f', mid='#c98f56', light='#e8b87c', dark='#6e4426')
# Name and height in the drawing's pixels of the rows of the road. 200 of these pixels are one metre in the game
ROWS = [('base', 74), ('mud', 92), ('soft', 104), ('rock', 170), ('ice', 104), ('wood', 34)]


# ---------- Small tools ----------
def picture(body, x, y, w, h, scale, defs=''):
    svg = f'<svg xmlns="{NS[1:-1]}" width="{w}" height="{h}" viewBox="{x} {y} {w} {h}" stroke-linejoin="round" stroke-linecap="round">{defs}{body}</svg>'
    png = subprocess.run(['rsvg-convert', '-w', str(round(w * scale)), '-h', str(round(h * scale))], input=svg.encode(), stdout=subprocess.PIPE, check=True).stdout
    return Image.open(BytesIO(png)).convert('RGBA')

def text(nodes): return ''.join(ET.tostring(n, encoding='unicode') for n in nodes)
def path(d, fill, more=''): return f'<path d="{d}" fill="{fill}" {more}/>'
def line(d, ink, w, more=''): return f'<path d="{d}" fill="none" stroke="{ink}" stroke-width="{w}" {more}/>'
def poly(pts): return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z'
def around(body): return f'{body}<g transform="translate({W} 0)">{body}</g><g transform="translate({-W} 0)">{body}</g>'  # goes on at the other edge

def bleed(im):
    """Give clear pixels the colour of their neighbours, so no edge gets a dark rim in the small versions."""
    a = np.asarray(im).astype(np.float32); rgb, al = a[..., :3] * a[..., 3:] / 255, a[..., 3:] / 255
    for _ in range(3):
        s, n = rgb.copy(), al.copy()
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)): s += np.roll(rgb, d, ax); n += np.roll(al, d, ax)
        new = al < 0.004; rgb = np.where(new, s / np.maximum(n, 1e-6) * 0.004, rgb); al = np.where(new & (n > 0), 0.004, al)
    out = np.concatenate([np.clip(rgb / np.maximum(al, 1e-6), 0, 255), a[..., 3:]], 2)
    return Image.fromarray(out.round().astype(np.uint8), 'RGBA')

def save(im, name, quality):
    """Flat colours pack smaller without loss than a photograph does; take whichever is smaller."""
    best = None
    for opt in (dict(lossless=True, quality=100, method=6), dict(quality=quality, alpha_quality=90, method=6)):
        b = BytesIO(); im.save(b, 'WEBP', **opt); best = b.getvalue() if best is None or len(b.getvalue()) < len(best) else best
    open(f'{OUT}/{name}.webp', 'wb').write(best); print(f'{name}: {im.width} x {im.height}, {len(best) / 1024:.0f} KB')


# ---------- Backdrop ----------
def backdrop(name, land, groups):
    clouds, rows, at, data = list(groups['sky'])[2:], [], 0, []
    todo = [('clouds', text(clouds), 40, 420, None)]
    for key, group, a, b, floor in land['back']:
        # below the ground line every row goes on in one colour, however far down the camera looks
        body = text(list(groups[group])[a:b]) + (f'<rect x="0" y="872" width="{W}" height="30" fill="{floor}"/>' if floor else '')
        if key == 'middle': body += f'<rect x="0" y="860" width="{W}" height="42" fill="#eed0a3"/>'
        todo.append((key, body, 0, 900, floor))
    for key, body, top, bottom, floor in todo:
        im = picture(body, 0, top, W, bottom - top, BACK); box = im.getchannel('A').getbbox(); first = max(0, box[1] - 2); last = im.height if key != 'clouds' else min(im.height, box[3] + 2)
        rows.append((key, im.crop((0, first, im.width, last)), at)); data.append([key, at, last - first, round(GROUND - (top + first / BACK))]); at += last - first + PAD
    sheet = Image.new('RGBA', (round(W * BACK), at))
    for _, im, y in rows: sheet.paste(im, (0, y))
    save(bleed(sheet), f'{name}-back', 86)
    return dict(size=[sheet.width, sheet.height], scale=BACK, rows={k: [y, h, over] for k, y, h, over in data})


# ---------- Earth ----------
def earth(name, groups):
    # The drawing's strip of earth twice, the second time moved along, so the eye does not find the repeat
    body = around(text(list(groups['subsoil'])[1:])); H = 420
    strip = f'<g transform="translate(0 {-GROUND})">{body}</g>'; second = f'<g transform="translate(0 {H})"><g transform="translate(1010 0)">{strip}</g><g transform="translate(-1390 0)">{strip}</g></g>'
    whole = strip + second; all_ = whole + f'<g transform="translate(0 {-2 * H})">{whole}</g><g transform="translate(0 {2 * H})">{whole}</g>'
    im = picture(all_, 0, 0, W, 2 * H, FINE); save(bleed(im), f'{name}-earth', 84)


# ---------- Road ----------
def mud_row(c, h, R):
    body, deep, soft, shine = c; pts, x = [], 0
    out = f'<rect x="0" y="0" width="{W}" height="{h - 34}" fill="{body}"/>'
    while x < W:  # soft lobes hang into the earth
        w = R.uniform(46, 110); w = W - x if W - x - w < 46 else w; d = R.uniform(12, 32); pts.append((x, w, d)); x += w
    out += path(f'M0 {h - 36}' + ''.join(f'Q{x + w * .1:.1f} {h - 36 + d * 1.3:.1f} {x + w * .5:.1f} {h - 36 + d:.1f}T{x + w:.1f} {h - 36}' for x, w, d in pts) + 'V0H0Z', body)
    out = f'<g transform="translate(0 0)">{out}</g>'
    for _ in range(46):
        x, y, w = R.uniform(0, W), R.uniform(24, h - 40), R.uniform(24, 74); out += around(path(f'M{x - w:.1f} {y:.1f}Q{x - w * .3:.1f} {y - 6:.1f} {x + w * .3:.1f} {y - 4:.1f}T{x + w:.1f} {y:.1f}Q{x:.1f} {y + 7:.1f} {x - w:.1f} {y:.1f}Z', R.choice([deep, deep, soft])))
    for _ in range(34):  # wet light on it, close to the top
        x, y, w = R.uniform(0, W), R.uniform(13, 34), R.uniform(12, 46); out += around(line(f'M{x - w:.1f} {y:.1f}H{x + w:.1f}', shine, R.choice([3, 4, 5]), 'opacity=".75"'))
    for _ in range(26):
        x, y, r = R.uniform(0, W), R.uniform(20, h - 46), R.uniform(3, 7); out += around(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{soft}" stroke="{deep}" stroke-width="2"/>')
    return out

def wave(y, a, k, phase): return [(x, y + a * math.sin(2 * math.pi * k * x / W + phase) + a * .45 * math.sin(2 * math.pi * (2 * k + 1) * x / W + phase * 2.3)) for x in range(0, W + 1, 12)]
def sheet(pts, foot=0): return poly(pts + [(W, foot), (0, foot)])

def soft_row(c, h, R, ink):
    body, shade, light = c; out = path(sheet(wave(h - 16, 7, 14, 1)), shade) + path(sheet(wave(h - 34, 7, 13, 2.2)), body)
    for y, a, k, p in ((h * .30, 4, 9, .4), (h * .50, 5, 11, 3.1)):  # layers the wind has laid down, broken here and there
        w = wave(y, a, k, p); i = 0
        while i < len(w) - 6: n = R.randint(6, 26); out += line('M' + 'L'.join(f'{x:.1f} {q:.1f}' for x, q in w[i:i + n]), shade, 4); i += n + R.randint(3, 9)
    for _ in range(60): x, y = R.uniform(0, W), R.uniform(16, h - 44); out += around(path(f'M{x - 9:.1f} {y:.1f}l7 -3 11 1 -5 4Z', R.choice([shade, light])))
    return out

def rock_row(c, h, R):
    ink, body, mid, light = c; out = ''
    def block(x0, x1, y0, y1, flat):
        w, q = x1 - x0, y1 - y0; j = lambda s: R.uniform(-s, s); lean = R.uniform(-8, 8)
        a, b, d, e, f = (x0 + 2, y0), (x1 - 2, y0 if flat else y0 + abs(j(5))), (x1 - 3 + lean * .4, y0 + q * R.uniform(.55, .8)), (x1 - w * R.uniform(.10, .25), y1 - abs(j(5))), (x0 + w * R.uniform(.04, .16), y1 - abs(j(8)))
        g = (x0 + j(3), y0 + q * R.uniform(.45, .7)); m = (x0 + w * R.uniform(.45, .65), y0 + q * R.uniform(.34, .5)); n = (x0 + w * R.uniform(.16, .28), y0 + q * R.uniform(.26, .40))
        s = path(poly([a, b, d, e, f, g]), body) + path(poly([a, b, (b[0] - w * .10, y0 + q * .30), m, n]), light) + path(poly([b, d, e, m, (b[0] - w * .10, y0 + q * .30)]), mid)
        for _ in range(R.randint(1, 3)): x, y = R.uniform(x0 + w * .2, x1 - w * .25), R.uniform(y0 + q * .5, y1 - 14); s += line(f'M{x:.1f} {y:.1f}l{R.uniform(8, 16):.1f} {R.uniform(-7, 3):.1f}l{R.uniform(4, 12):.1f} {R.uniform(2, 9):.1f}', ink, 2.5, 'opacity=".6"')
        return s + line(poly([a, b, d, e, f, g]), ink, 4.5)
    def course(y0, y1, lo, hi, flat, slip):
        x, s = 0, ''
        while x < W: w = R.uniform(lo, hi); w = W - x if W - x - w < lo else w; s += block(x + slip, x + slip + w, y0, y1 - R.uniform(0, 22) * (not flat), flat); x += w
        return s
    under = course(h * .52, h - 4, 90, 190, False, 60); upper = course(0, h * .56, 110, 240, True, 0)
    return f'<g transform="translate(0 0)">{around(under)}{around(upper)}</g>'

def ice_row(h, R):
    c = ICE; low = wave(h - 12, 6, 8, .6); out = path(sheet(low), c['deep']) + path(sheet(wave(h - 40, 6, 9, 2)), c['body']) + path(sheet(wave(20, 3, 12, 1)), c['light'])
    for _ in range(26): x, w = R.uniform(0, W), R.choice([7, 12, 22]); y0, y1 = R.uniform(8, 26), R.uniform(h * .45, h - 24); out += around(path(poly([(x, y0), (x + w, y0), (x + w - (y1 - y0) * .8, y1), (x - (y1 - y0) * .8, y1)]), '#ffffff', 'opacity=".45"'))
    for _ in range(15):
        x, y = R.uniform(0, W), 0; d = f'M{x:.1f} {y}'
        for _ in range(R.randint(2, 4)): x += R.uniform(-22, 22); y += R.uniform(12, 26); d += f'L{x:.1f} {min(y, h - 20):.1f}'
        out += around(line(d, c['ink'], 2.5, 'opacity=".55"'))
    return out + line('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in low), c['ink'], 4)

def wood_row(h, R):
    c = WOOD; out, x = f'<rect width="{W}" height="{h}" fill="{c["body"]}"/>', 0
    while x < W:
        w = R.uniform(150, 260); w = W - x if W - x - w < 150 else w; out += f'<rect x="{x:.1f}" y="0" width="{w:.1f}" height="{h - 2}" fill="{R.choice([c["body"], c["mid"]])}" stroke="{c["ink"]}" stroke-width="4"/>'
        for _ in range(4): a, y = R.uniform(x + 10, x + w * .5), R.uniform(12, h - 8); out += line(f'M{a:.1f} {y:.1f}h{R.uniform(30, w * .4):.1f}', c['dark'], 2.5)
        for q in (x + 12, x + w - 12): out += f'<circle cx="{q:.1f}" cy="{h * .55:.1f}" r="3.5" fill="{c["ink"]}"/>'
        x += w
    return out

# Loose things that roll or lie about, drawn around their middle: 100 pixels are the radius
def boulder(c, R):
    ink, body, mid, light = c; n = 9; ring = [(math.cos(i / n * 6.2832 + .2) * R.uniform(84, 100), math.sin(i / n * 6.2832 + .2) * R.uniform(78, 96)) for i in range(n)]
    core = [(math.cos(i / 5 * 6.2832 + .5) * R.uniform(34, 50), math.sin(i / 5 * 6.2832 + .5) * R.uniform(30, 46)) for i in range(5)]; out = path(poly(ring), body)
    for i in range(n):  # one face from every second corner to the core; the light comes from the upper right
        p, q = ring[i], ring[(i + 1) % n]; m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); lit = (m[0] * .5 - m[1] * .85) / math.hypot(*m); near = min(core, key=lambda k: math.dist(k, m)); after = min(core, key=lambda k: math.dist(k, q))
        out += path(poly([p, q, after, near]), light if lit > .55 else mid if lit > -.25 else body)
    return out + path(poly(core), mid) + line(f'M{core[2][0]:.0f} {core[2][1]:.0f}l-26 16l-6 20', ink, 5) + line(poly(ring), ink, 9)
def twig(): c = WOOD; return line('M-190 6Q-60 -26 60 2T190 -6', c['ink'], 48) + line('M60 0L112 -44', c['ink'], 30) + line('M60 0L112 -44', c['body'], 15) + line('M-190 6Q-60 -26 60 2T190 -6', c['body'], 32) + line('M-180 -2Q-60 -32 60 -6T176 -13', c['light'], 7)
def butt(R):
    c = WOOD; ring = lambda r, k: poly([(math.cos(a / 24 * 6.2832) * r * (1 + k * math.sin(a / 24 * 6.2832 * 3 + r)), math.sin(a / 24 * 6.2832) * r * (1 + k * math.sin(a / 24 * 6.2832 * 3 + r))) for a in range(24)])
    out = path(ring(95, .02), c['dark'], f'stroke="{c["ink"]}" stroke-width="9"') + path(ring(74, .02), c['mid']) + path(ring(70, .02), c['light'], 'opacity=".5"')
    for r in (56, 40, 25, 11): out += line(ring(r, .04), c['dark'], 4)
    for _ in range(3): a = R.uniform(0, 6.28); out += line(f'M0 0L{math.cos(a) * R.uniform(40, 66):.0f} {math.sin(a) * R.uniform(40, 66):.0f}', c['dark'], 4)
    return out

def road(name, land, groups):
    R = random.Random(name); surface = list(groups['surface']); stone = land['rock']; own = (land['ink'], land['body'], land['mid'], land['light']); at, rows, sheet_ = 0, {}, []
    draw = {'base': f'<g transform="translate(0 {-GROUND})">{text(surface[:48] + surface[50:])}</g>', 'mud': mud_row(land['mud'], 92, R), 'soft': soft_row(land['soft'], 104, R, land['ink']), 'rock': rock_row(stone, 170, R), 'ice': ice_row(104, R), 'wood': wood_row(34, R)}
    for key, h in ROWS:
        im = picture(draw[key], 0, 0, W, h, FINE); top = PAD; tall = im.height; row = Image.new('RGBA', (im.width, tall + 2 * PAD)); row.paste(im.crop((0, 0, im.width, 1)).resize((im.width, PAD)), (0, 0)); row.paste(im, (0, PAD)); rows[key] = [at + PAD, tall]; sheet_.append((row, 0, at)); at += row.height
    # Plants and stones beside the road, packed into rows by height
    things, find = [], land['pieces']; side = [g for g in groups['roadside']]
    for kind, picks in find.items():
        for i, k in enumerate(picks):
            node = side[k]; inner = text(list(node)); im = picture(inner, -250, -250, 500, 262, FINE * 1.25); box = im.getchannel('A').getbbox(); f = FINE * 1.25
            things.append((f'{kind}{i}', im.crop(box), f, (250 * f - box[0], 250 * f - box[1])))
    for i in range(4): things.append((f'rock{i}', picture(boulder(stone, R), -108, -108, 216, 216, .5), .5, (54, 54)))
    for i in range(3): things.append((f'log{i}', picture(butt(R), -104, -104, 208, 208, .5), .5, (52, 52)))
    things.append(('twig', picture(twig(), -220, -80, 440, 160, .42), .42, (92.4, 33.6)))
    things.sort(key=lambda t: -t[1].height); x, line_h, pieces = 2, 0, {}
    for key, im, f, (ax, ay) in things:
        if x + im.width + 4 > round(W * FINE): x, at, line_h = 2, at + line_h + 4, 0
        sheet_.append((im, x, at)); pieces[key] = [x, at, im.width, im.height, round(ax / im.width, 4), round(ay / im.height, 4), round(f, 4)]; x += im.width + 4; line_h = max(line_h, im.height)
    out = Image.new('RGBA', (round(W * FINE), at + line_h + 2))
    for im, x, y in sheet_: out.paste(im, (x, y))
    save(bleed(out), f'{name}-road', 88); return dict(size=[out.width, out.height], rows=rows, pieces=pieces)


def main():
    data = {}
    for name, land in LANDS.items():
        root = ET.parse(f'{HERE}/lands/{name}.svg').getroot(); groups = {g.get('id'): g for g in root if g.tag == NS + 'g'}; stops = {g.get('id'): [s.get('stop-color') for s in g] for g in root.iter(NS + 'linearGradient')}; sun = next(e for e in groups['sky'] if e.tag == NS + 'circle')
        data[name] = dict(sky=stops['sky'], earth=stops['earth'], sun=[float(sun.get('cx')) / W, GROUND - float(sun.get('cy')), float(sun.get('r')), sun.get('fill')], colours=dict(ink=land['ink'], body=land['body'], mid=land['mid'], light=land['light'], mud=land['mud'], soft=land['soft'], rock=land['rock']), back=backdrop(name, land, groups), road=road(name, land, groups))
        earth(name, groups)
    for name in ('axle', 'shaft'): save(bleed(Image.open(BytesIO(subprocess.run(['rsvg-convert', '-z', '1.5', f'{HERE}/broken/{name}.svg'], stdout=subprocess.PIPE, check=True).stdout)).convert('RGBA')), f'broken-{name}', 88)
    json.dump(data, open(DATA, 'w'), indent=1); open(DATA, 'a').write('\n')

main()
