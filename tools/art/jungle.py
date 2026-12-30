"""Builds the jungle from CC0 plant scans (Poly Haven, see docs/ASSETS.md): loose plants for the roadside and three
wide layers that repeat, from near to far. Usage: python3 tools/art/jungle.py <games-redclay/web/img> <public/art>"""
import sys, json
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageDraw

SRC, OUT = sys.argv[1], sys.argv[2]
rnd = np.random.default_rng(7)
sheet = Image.open(f'{SRC}/cards_c.webp').convert('RGB'); T = 512 # the outline of the leaves is the green channel of the companion file
sheet.putalpha(Image.open(f'{SRC}/cards_n.webp').split()[1].resize(sheet.size).point(lambda v: 0 if v < 70 else 255 if v > 190 else int((v - 70) * 2.125)))
NAMES = ['jac1', 'jac2', 'isl1', 'isl2', 'sml1', 'sml2', 'pac1', 'pac2', 'anth', 'fern', 'fernt', 'cala', 'palm', 'banana', 'grass', 'extra']
tile = {n: sheet.crop(((i % 4) * T, (i // 4) * T, (i % 4 + 1) * T, (i // 4 + 1) * T)) for i, n in enumerate(NAMES)}
frond = {n: tile[n].resize((T // 2, T)) if n == 'palm' else tile[n].resize((int(T * .55), T)) for n in ('palm', 'banana')}
bark = Image.open(f'{SRC}/bark_c.webp').convert('RGB')

def light(im, gain, warm=(1, 1, 1)):
    a = np.asarray(im).astype(np.float32); a[..., :3] = np.clip(a[..., :3] * gain * np.array(warm), 0, 255); return Image.fromarray(a.astype(np.uint8), 'RGBA')
def put(canvas, im, x, y, w, angle=0, flip=False, gain=1.0, warm=(1, 1, 1)):
    q = im.transpose(Image.FLIP_LEFT_RIGHT) if flip else im
    q = q.resize((max(2, int(w)), max(2, int(w * q.height / q.width))), Image.LANCZOS)
    if angle: q = q.rotate(angle, expand=True, resample=Image.BICUBIC)
    canvas.alpha_composite(light(q, gain, warm), (0, 0)) if False else wrap(canvas, light(q, gain, warm), int(x - q.width / 2), int(y - q.height / 2))
def wrap(canvas, q, x, y):
    W, H = canvas.size
    for dx in (-W, 0, W):
        X, Y = x + dx, y
        if X >= W or X + q.width <= 0 or Y >= H or Y + q.height <= 0: continue
        cx, cy = max(0, -X), max(0, -Y); canvas.alpha_composite(q.crop((cx, cy, min(q.width, W - X), min(q.height, H - Y))), (max(0, X), max(0, Y)))

def trunk(canvas, x, y0, y1, w0, w1, lean, gain):
    """A trunk from the foot (x, y0) up to y1, lit from the right."""
    h = int(y0 - y1); reach = int(w0 * 1.3 + abs(lean) + 8); pic = np.zeros((h, reach * 2, 4), np.float32); at = np.arange(reach * 2) - reach + .5; skin = np.asarray(bark).astype(np.float32)
    for i in range(h):
        t = i / h; w = w0 + (w1 - w0) * t ** .7 + w0 * .9 * max(0, 1 - i / (w0 * 1.6)) ** 2.4; u = (at - lean * t - np.sin(t * 3 + x) * w0 * .3) / (w / 2)
        shade = np.clip(.34 + .5 * np.sqrt(np.clip(1 - (u - .35) ** 2 / 1.9, 0, 1)) + .25 * np.clip(u, 0, 1), 0, 1.2) * gain; k = (int(x * 3) % 500 + (np.clip(u, -1, 1) + 1) * 210) % (skin.shape[1] - 1)
        a = k.astype(int); f = (k - a)[:, None]; row = skin[(i * 2) % skin.shape[0]]; pic[h - 1 - i, :, :3] = (row[a] * (1 - f) + row[a + 1] * f) * shade[:, None] * np.array([1.02, .98, .86]); pic[h - 1 - i, :, 3] = np.clip((1 - np.abs(u)) * w / 2 + .5, 0, 1) * 255 # edges fade over one pixel
    wrap(canvas, Image.fromarray(np.clip(pic, 0, 255).astype(np.uint8), 'RGBA'), int(x) - reach, int(y0) - h)

def crown(canvas, x, y, r, names, size, n, gain, warm=(1.05, 1, .8)):
    """Leaf cards from the inside out: dark within, lit on the upper right where the late sun comes from."""
    for k in range(n):
        q = (k + 1) / n; a = rnd.uniform(0, 6.28); d = r * np.sqrt(q) * rnd.uniform(.75, 1.05); dx, dy = np.cos(a) * d, np.sin(a) * d * .62
        sun = .5 + .5 * np.clip((dx * .55 - dy * 1.1) / r, -1, 1); g = gain * (.42 + .5 * q * sun + .28 * sun)
        put(canvas, tile[names[k % len(names)]], x + dx, y + dy, size * rnd.uniform(.75, 1.25), rnd.uniform(-60, 60), rnd.random() < .5, g, tuple(1 + (c - 1) * sun for c in warm))

LEAF = [['isl1', 'isl2'], ['sml1', 'sml2'], ['pac1', 'pac2'], ['jac1', 'jac2', 'sml1']]
def forest(W, H, trees, big, under, gain, seed):
    global rnd; rnd = np.random.default_rng(seed); c = Image.new('RGBA', (W, H)); foot = H - 40
    for i in range(trees):
        x = (i + rnd.uniform(.2, .8)) * W / trees; top = H * rnd.uniform(.10, .30); w = big * rnd.uniform(.7, 1.25)
        trunk(c, x, foot, top, w, w * .45, rnd.uniform(-60, 60), gain * .8)
        fam = LEAF[rnd.integers(len(LEAF))]
        for j in range(rnd.integers(3, 6)): crown(c, x + rnd.uniform(-1, 1) * W / trees * .55, top + rnd.uniform(-.06, .16) * H, big * rnd.uniform(2.6, 4), fam, big * rnd.uniform(3, 4.2), 26, gain)
    for i in range(under):
        x = rnd.uniform(0, W); n = ['palm', 'banana', 'fern', 'anth', 'cala', 'fernt', 'sml1', 'pac1'][rnd.integers(8)]; s = big * rnd.uniform(2, 4.4)
        if n in ('palm', 'banana'):
            for a in np.linspace(-78, 78, 9) + rnd.uniform(-8, 8, 9): put(c, frond[n], x + np.sin(np.radians(a)) * s * .46, foot - np.cos(np.radians(a)) * s * .42, s * (.34 if n == 'palm' else .40), -a, rnd.random() < .5, gain * rnd.uniform(.55, 1.05), (1.08, 1, .78))
        else: put(c, tile[n], x, foot - s * .32, s, rnd.uniform(-12, 12), rnd.random() < .5, gain * rnd.uniform(.6, 1.05), (1.06, 1, .8))
    return c
def haze(im, k, tint=(176, 196, 176)):
    a = np.asarray(im).astype(np.float32); H = a.shape[0]; v = (k + (1 - k) * .16 * np.linspace(0, 1, H))[:, None, None]
    a[..., :3] = a[..., :3] * (1 - v) + np.array(tint) * v; return Image.fromarray(a.astype(np.uint8), 'RGBA')
def ridge(W, H, base, amp, col, seed):
    r = np.random.default_rng(seed); x = np.arange(W); y = np.zeros(W)
    for f in range(1, 90): y += r.normal() / f ** .85 * np.sin(2 * np.pi * f * x / W + r.uniform(0, 6.28))
    y = base + amp * y / np.abs(y).max(); m = np.arange(H)[:, None] > y[None]; soft = np.clip((np.arange(H)[:, None] - y[None]) / 1.6, 0, 1)
    n = r.normal(size=(H // 4 + 1, W // 4)); tex = np.asarray(Image.fromarray(((n - n.min()) / np.ptp(n) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32) / 255 - .5
    fall = np.clip((np.arange(H)[:, None] - y[None]) / (H * .5), 0, 1)[..., None]
    a = np.zeros((H, W, 4), np.float32); a[..., :3] = np.array(col) * (1 + .22 * tex[..., None]) * (1 - fall) + np.array([190, 202, 176]) * fall; a[..., 3] = soft * 255; void = m; return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')

meta = {}
save = lambda im, name, q=80: im.save(f'{OUT}/{name}.webp', quality=q, method=6, alpha_quality=80)
save(forest(2048, 860, 5, 74, 34, .92, 11), 'near')
save(haze(forest(2048, 760, 9, 46, 40, .95, 23), .30), 'middle', 76)
save(haze(forest(2048, 560, 17, 26, 46, 1.0, 31).filter(ImageFilter.GaussianBlur(.7)), .58), 'far', 72)
save(ridge(2048, 420, 150, 70, (118, 146, 122), 3), 'hills', 78)
save(ridge(2048, 420, 170, 110, (150, 174, 160), 9), 'range', 78)
sky = Image.open(f'{SRC}/sky.webp').convert('RGB'); a = np.asarray(sky.resize((1536, 600))).astype(np.float32); H = a.shape[0]; t = np.linspace(0, 1, H)[:, None, None]
# late in the day: warm low down, on the right side where the sun stands
X = np.linspace(0, 1, a.shape[1])[None, :, None]; glow = np.exp(-(((X - .78) / .30) ** 2)) * np.clip(t * 1.25 - .15, 0, 1); a = a * (1 - .30 * t) + np.array([232, 214, 178]) * .30 * t; a = a * (1 - .55 * glow) + np.array([255, 226, 168]) * .55 * glow
Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{OUT}/sky.webp', quality=82)

# Loose plants for the verge, trimmed, lit, and their size as a share of a metre
rnd = np.random.default_rng(5); plants = []
def keep(im, name, metres):
    b = im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox(); im = im.crop(b); plants.append((name, im, metres))
def bouquet(name, n, spread, size, gain):
    c = Image.new('RGBA', (900, 700))
    for a in sorted(np.linspace(-spread, spread, n) + rnd.uniform(-9, 9, n), key=lambda v: -abs(v)): put(c, frond[name], 450 + np.sin(np.radians(a)) * size * .46, 640 - np.cos(np.radians(a)) * size * .42, size * (.42 if name == 'palm' else .5), -a, rnd.random() < .5, gain * rnd.uniform(.7, 1.1), (1.08, 1, .78))
    return c
keep(light(tile['grass'], 1.0, (1.1, 1, .7)), 'grass', .55); keep(light(tile['fern'], .95, (1.06, 1, .8)), 'fern', .8); keep(light(tile['anth'], .9, (1.06, 1, .8)), 'anth', .8); keep(light(tile['cala'], .85, (1.08, 1, .8)), 'cala', .75)
keep(bouquet('palm', 13, 84, 430, .9), 'palm', 1.9); keep(bouquet('banana', 8, 70, 440, .92), 'banana', 2.4); keep(light(tile['fernt'], .95, (1.06, 1, .8)), 'fernt', 1.5); keep(light(tile['pac1'], .95, (1.06, 1, .8)), 'shrub', 1.6)
b = Image.new('RGBA', (700, 560)); crown(b, 350, 300, 210, ['sml1', 'sml2', 'pac1'], 230, 34, 1.0); keep(b, 'bush', 1.7)
W = 1024; atlas = Image.new('RGBA', (W, 1024)); x = y = row = 0; at = {}
for name, im, m in sorted(plants, key=lambda p: -p[1].height):
    s = 300 / max(im.size) if name in ('palm', 'banana', 'fernt', 'bush') else 230 / max(im.size); im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    if x + im.width + 4 > W: x = 0; y += row + 4; row = 0
    atlas.alpha_composite(im, (x, y)); at[name] = [x, y, im.width, im.height, m]; x += im.width + 4; row = max(row, im.height)
atlas = atlas.crop((0, 0, W, y + row)); save(atlas, 'plants', 84); d = json.load(open('src/data/plants.json')); d['jungle'] = at; json.dump(d, open('src/data/plants.json', 'w'))
for n in ('clay', 'mud', 'grit', 'moss', 'bark', 'litter'): Image.open(f'{SRC}/{n}_c.webp').convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{OUT}/{n}.webp', quality=78)
print(at)
