"""Turns drawn vehicles into the pictures the game loads: a finished body in every paint, wheels, axles and springs, each cut to its own edge.
A folder of drawings holds vehicles.json and <id>.svg or <id>/<id>.svg, with the layers axle-rear, shock-rear, axle-front, shock-front, body
(frame, main-paint, trim), wheel-rear and wheel-front, and a gradient called paint. vehicles.json gives, in pixels from the top left, the hub,
the diameter of the tyre, the upper end of the spring (shockTop) and the pivot of the arms (linkMount or armMount) of each axle. A spring may
also be drawn at full length, as a hidden layer extended-shock-rear that ends at extendedBase, and it may end at shockBase instead of the hub.
tail is the middle of the rear lamp, where that is not in the truck's own data; closed says that the wheel arches are dark inside.
Where everything belongs goes into src/data/painted.json, in metres from the middle between the wheels, heights from the front wheel's centre.
The paints are those of the truck in src/data. A changed drawing needs nothing else than this; a vehicle listed in painted.json is drawn this way.
Needs rsvg-convert and the font DejaVu Sans Bold. Usage: python3 tools/art/painted.py [folder] [names]"""
import io, json, os, re, subprocess, sys
from PIL import Image

args = sys.argv[1:]; HERE = args.pop(0) if args and os.path.isdir(args[0]) else 'tools/art/vehicles'; OUT, DATA = 'public/art', 'src/data/painted.json'; BODY, WHEEL = 240, 400  # pixels per metre that the game gets

def layers(svg): return re.findall(r'<g\b[^>]*?\bid="([^"]+)"[^>]*inkscape:groupmode', svg)
def span(svg, name):
    start = re.search(rf'<g\b[^>]*?\bid="{re.escape(name)}"', svg).start(); depth = 0
    for m in re.finditer(r'<g\b[^>]*?(/?)>|</g>', svg[start:]):
        if m.group(1): continue
        depth += -1 if m.group() == '</g>' else 1
        if depth == 0: return start, start + m.end()
def only(svg, keep):
    """The drawing with the other layers taken out, and the one that is kept made visible."""
    for name in layers(svg):
        if name == keep or keep == 'body' and name in ('frame', 'main-paint', 'trim') or not re.search(rf'\bid="{re.escape(name)}"', svg): continue
        a, b = span(svg, name); svg = svg[:a] + svg[b:]
    a = re.search(rf'<g\b[^>]*?\bid="{re.escape(keep)}"[^>]*>', svg); return svg[:a.start()] + re.sub(r'\s(display="none"|visibility="hidden"|style="[^"]*display:\s*none[^"]*")', '', a.group()) + svg[a.end():]
def draw(svg, scale): return Image.open(io.BytesIO(subprocess.run(['rsvg-convert', '-z', str(scale)], input=svg.encode(), capture_output=True, check=True).stdout)).convert('RGBA')
def painted(svg, colour): a = re.search(r'<linearGradient\b[^>]*\bid="paint"', svg).start(); b = svg.index('</linearGradient>', a); return svg[:a] + re.sub(r'stop-color="#\w+"', f'stop-color="{colour}"', svg[a:b]) + svg[b:]

meta = json.load(open(f'{HERE}/vehicles.json')); per = meta['pixelsPerMetre']; listed = meta['vehicles']; listed = listed if isinstance(listed, dict) else {v['id']: v for v in listed}
paints = {t['id']: t['paints'] for f in ('trucks', 'own-trucks') for t in json.load(open(f'src/data/{f}.json')) if 'paints' in t}
out = json.load(open(DATA)) if os.path.exists(DATA) else {}; total = 0
for id, v in listed.items():
    if args and id not in args: continue
    svg = next(open(f).read() for f in (f'{HERE}/{id}.svg', f'{HERE}/{id}/{id}.svg', f'{HERE}/vehicles/{id}/{id}.svg') if os.path.exists(f)); ends = (('front', v['front']), ('rear', v['rear'])); names = layers(svg)
    middle, zero = sum(e['hub'][0] for _, e in ends) / 2, v['front']['hub'][1]; place = lambda p: [round((p[0] - middle) / per, 4), round((zero - p[1]) / per, 4)]
    def save(im, name, scale):
        global total
        box = im.getchannel('A').point(lambda a: 255 if a > 3 else 0).getbbox(); im = im.crop(box); path = f'{OUT}/{id}-{name}.webp'; im.save(path, quality=88, method=6, alpha_quality=92); total += os.path.getsize(path)
        x, y = place((box[0] / scale, box[1] / scale)); return [x, y, round(im.width / scale / per, 4), round(im.height / scale / per, 4)]
    k = BODY / per; mine = out[id] = {'body': None, 'wheel': [], 'axle': [], 'spring': [], 'hub': [], 'link': [], 'mount': [], 'foot': [], 'drawn': []}
    if v.get('closed'): mine['closed'] = True
    if 'tail' in v: mine['tail'] = place(v['tail'])
    for i, colour in enumerate(paints[id]): mine['body'] = save(draw(painted(only(svg, 'body'), colour), k), f'body{i}', k)
    size = [e.get('diameter', v.get('tyreDiameter')) for _, e in ends]
    for i, (end, e) in enumerate(ends):
        long = f'extended-shock-{end}'; long = long if long in names else None; foot = e.get('shockBase', e['hub'])
        for key, at in (('hub', e['hub']), ('link', e.get('linkMount') or e['armMount']), ('mount', e['shockTop']), ('foot', foot), ('drawn', e['extendedBase'] if long else foot)): mine[key].append(place(at))
        mine['axle'].append(save(draw(only(svg, f'axle-{end}'), k), f'axle{i}', k)); mine['spring'].append(save(draw(only(svg, long or f'shock-{end}'), k), f'spring{i}', k)); d = size[i]; mine['wheel'].append(round(d / per, 4))
        if i and d == size[0]: continue  # the same wheel all round
        z = min(1, 512 / d) * WHEEL / per; im = draw(only(svg, f'wheel-{end}'), z); x, y = e['hub']; path = f'{OUT}/{id}-wheel{i}.webp'; im.crop([round(q * z) for q in (x - d / 2, y - d / 2, x + d / 2, y + d / 2)]).save(path, quality=90, method=6, alpha_quality=92); total += os.path.getsize(path)
json.dump(out, open(DATA, 'w'), indent=1); print(f'{total / 1024:.0f} KB', [i for i in listed if not args or i in args])
