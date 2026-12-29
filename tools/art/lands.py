"""Makes the scenery of the desert, the frozen pass and the red canyon. Mountains, dunes and mesas are height fields worked out
from noise and lit by one low sun, all in this file; trees and bushes are put together from the CC0 plant scans the jungle uses.
Usage: python3 tools/art/lands.py <games-redclay/web/img> <public/art> [desert|snow|canyon]"""
import json, sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]; ONLY = sys.argv[3] if len(sys.argv) > 3 else None
rnd = np.random.default_rng(7); smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

# ---------- Noise that repeats at its edges ----------
def noise(h, w, wave, beta=2.0, seed=0, ax=1.0, ay=1.0):
    """Random relief, about -1 to 1. wave: longest wave as a share of the width; ax, ay stretch it along or across."""
    r = np.random.default_rng(seed); fy = np.fft.fftfreq(h)[:, None] * w * ay; fx = np.fft.rfftfreq(w)[None] * w * ax; f = np.sqrt(fx * fx + fy * fy); f[0, 0] = 1
    s = np.where(f < 1 / wave, (f * wave) ** 2, 1) * f ** (-beta) * np.exp(2j * np.pi * r.random(f.shape)) * (f < w * .42); s[0, 0] = 0
    n = np.fft.irfft2(s, (h, w)); return n / (np.abs(n).std() * 3 + 1e-9)
def ridged(h, w, wave, octaves, seed, **k):
    out = np.zeros((h, w)); weight = 1.0; amp = 1.0; total = 0
    for o in range(octaves):
        n = 1 - np.abs(noise(h, w, wave / 2 ** o, 3.2, seed + o, **k)) * 1.7; n = np.clip(n, 0, 1) ** 1.4; out += amp * n * weight; weight = np.clip(n * 1.6, 0, 1); total += amp; amp *= .5
    return out / total

SUN = np.array([.62, .50, .60]); SUN = SUN / np.linalg.norm(SUN) # right, up, towards the viewer
def paint(h, albedo, W, H, metres, depth, tilt, sun, sky, haze, thick, foot=.0, crease=1.0, wall=None):
    """A height field seen from the side. h[z, x] in metres, z from far to near; metres: width of the picture; tilt: how much farther ground lies higher."""
    nz, w = h.shape; h = h * smooth(0, .22, np.linspace(1, 0, nz))[:, None] # runs out level towards the viewer, so no bare front edge shows
    px = W / metres; dx = metres / w; dz = depth / nz
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * dx); gz = np.gradient(h, dz, axis=0); n = np.stack([-gx, np.ones_like(h), -gz], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
    lit = np.clip(n @ SUN, 0, 1); dark = np.zeros_like(h); t = SUN[1] / SUN[0]
    for k in range(1, 90): dark = np.maximum(dark, np.roll(h, -k, 1) - k * dx * t * 1.05 - h)
    lit *= 1 - smooth(.0, .6 * dx * 6, dark) * .92
    hollow = np.clip(1 - crease * (np.asarray(sum(np.roll(h, s, 1) for s in (-6, -3, 3, 6))) / 4 - h) / (dx * 5), .45, 1.12)
    light = (np.array(sun) * lit[..., None] + np.array(sky) * (.55 + .45 * n[..., 1:2]) * hollow[..., None]); c = albedo * light; grain = 1 + .10 * noise(H, W, .02, .9, 3)[..., None] + .10 * noise(H, W, .12, 1.4, 4, ax=2.5)[..., None]
    img = np.zeros((H, W, 4), np.float32); rows = np.arange(H)[:, None]; xs = (np.arange(W) * w / W).astype(int)
    for z in range(nz):
        far = 1 - z / (nz - 1); y = H - (h[z, xs] + foot + far * depth * tilt) * px; m = np.clip(rows - y[None] + 1, 0, 1); k = thick[0] + (thick[1] - thick[0]) * far
        if wall is None: col = (c[z, xs] * (1 - k) + np.array(haze) * k)[None]
        else: # a cliff shows its layers at the height where they lie
            up = (H - rows) / px - foot - far * depth * tilt; at = np.clip(((up + wall[2][z, xs][None]) / wall[1]), 0, len(wall[0]) - 1.01); i = at.astype(int); f = (at - i)[..., None]; col = (wall[0][i] * (1 - f) + wall[0][i + 1] * f) * grain * light[z, xs][None] * (1 - k) + np.array(haze) * k
        img[..., :3] = img[..., :3] * (1 - m[..., None]) + col * m[..., None]; img[..., 3] = np.maximum(img[..., 3], m)
    return img
def film(a): # the same soft shoulder as the ground's shader
    c = np.clip(a[..., :3], 0, None); c = c / (c * .32 + .84); return Image.fromarray((np.clip(np.concatenate([c ** .94, a[..., 3:4]], 2), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')

# ---------- Plants, stones and trees ----------
sheet = Image.open(f'{SRC}/cards_c.webp').convert('RGB'); T = 512
sheet.putalpha(Image.open(f'{SRC}/cards_n.webp').split()[1].resize(sheet.size).point(lambda v: 0 if v < 70 else 255 if v > 190 else int((v - 70) * 2.125)))
NAMES = ['jac1', 'jac2', 'isl1', 'isl2', 'sml1', 'sml2', 'pac1', 'pac2', 'anth', 'fern', 'fernt', 'cala', 'palm', 'banana', 'grass', 'extra']
tile = {n: sheet.crop(((i % 4) * T, (i // 4) * T, (i % 4 + 1) * T, (i // 4 + 1) * T)) for i, n in enumerate(NAMES)}
def dye(im, color, keep=.25, gain=1.0):
    """Give a scan another colour but keep its light and dark."""
    a = np.asarray(im).astype(np.float32) / 255; l = a[..., :3] @ np.array([.33, .5, .17]); l = l[..., None] / max(.05, float((l * a[..., 3]).sum() / max(1, a[..., 3].sum())))
    a[..., :3] = np.clip((a[..., :3] * keep * 2 + np.array(color) * l * (1 - keep)) * gain, 0, 1); return Image.fromarray((a * 255).astype(np.uint8), 'RGBA')
def gain(im, g): a = np.asarray(im).astype(np.float32); a[..., :3] = np.clip(a[..., :3] * np.array(g), 0, 255); return Image.fromarray(a.astype(np.uint8), 'RGBA')
def wrap(canvas, q, x, y):
    W, H = canvas.size
    for X in (x - W, x, x + W):
        if X >= W or X + q.width <= 0 or y >= H or y + q.height <= 0: continue
        cx, cy = max(0, -X), max(0, -y); canvas.alpha_composite(q.crop((cx, cy, min(q.width, W - X), min(q.height, H - y))), (max(0, X), max(0, y)))
def put(canvas, im, x, foot, w, angle=0, g=1.0):
    q = im.transpose(Image.FLIP_LEFT_RIGHT) if rnd.random() < .5 else im; q = q.resize((max(2, int(w)), max(2, int(w * q.height / q.width))), Image.LANCZOS); q = q.rotate(angle, expand=True, resample=Image.BICUBIC) if angle else q
    wrap(canvas, gain(q, g), int(x - q.width / 2), int(foot - q.height))
def trim(im): return im.crop(im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
def bush(color, names, n=26, keep=.3, snow=0):
    c = Image.new('RGBA', (640, 460))
    for k in range(n):
        q = (k + 1) / n; a = rnd.uniform(0, 6.28); d = 170 * np.sqrt(q); x, y = 320 + np.cos(a) * d, 260 + np.sin(a) * d * .55; s = rnd.uniform(120, 200); sun = .5 + .5 * np.clip((np.cos(a) * .55 - np.sin(a) * 1.0) * np.sqrt(q), -1, 1)
        l = dye(tile[names[k % len(names)]], color, keep); l = l.resize((int(s), int(s))).rotate(rnd.uniform(-70, 70), expand=True); c.alpha_composite(gain(l, .45 + .75 * sun * q + .1), (int(x - l.width / 2), int(y - l.height / 2)))
    return trim(frost(c, snow) if snow else c)
def frost(im, k):
    """Snow on whatever faces up: the upper edges of the picture's own shape."""
    a = np.asarray(im).astype(np.float32) / 255; al = a[..., 3]; up = np.zeros_like(al)
    for s in (3, 7, 13): up += np.clip(al - np.roll(al, s, 0), 0, 1) * (1 / (1 + s * .12))
    l = a[..., :3].mean(2); n = noise(al.shape[0], al.shape[1], .1, 1.2, 5); m = np.clip(up * .9 + (l - .28) * 1.4 + n * .25 - (1 - k) * .8, 0, 1)[..., None]
    a[..., :3] = a[..., :3] * (1 - m) + np.array([.90, .94, 1.0]) * (.72 + .34 * np.clip(l * 2, 0, 1))[..., None] * m; return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), 'RGBA')
def boulder(color, seed, flat=.72, snow=0.0, strata=0.0):
    S = 360; r = np.random.default_rng(seed); y, x = np.mgrid[-1.15:1.15:S * 1j, -1.15:1.15:S * 1j]; y = y / flat; a = np.arctan2(y, x); edge = .86 + sum(r.normal() * .10 / k ** .7 * np.cos(k * a + r.uniform(0, 6.28)) for k in range(2, 8))
    q = np.hypot(x, y) / edge; z = np.sqrt(np.clip(1 - np.clip(q, 0, 1) ** 2.6, 0, 1)); z = z + .16 * noise(S, S, .35, 2.4, seed) - .05 * np.abs(noise(S, S, .5, 2.0, seed + 1)); d = 2.3 / S; gy, gx = np.gradient(z, d); gx *= .8; gy *= .8
    n = np.stack([-gx, gy, np.ones_like(z)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True); lit = np.clip(n @ SUN, 0, 1); tex = 1 + .22 * noise(S, S, .08, 1.0, seed + 2) + strata * .35 * np.sin(y * 26 + 3 * noise(S, S, .6, 2.5, seed + 3))
    c = np.array(color) * tex[..., None] * (np.array([1.5, 1.28, 1.02]) * lit[..., None] + np.array([.34, .40, .48]) * (.5 + .5 * n[..., 1:2]))
    if snow: m = smooth(.35, .62, n[..., 1] + .12 * noise(S, S, .1, 1.4, seed + 4) - (1 - snow) * .5)[..., None]; c = c * (1 - m) + np.array([.88, .93, 1.0]) * (.62 + .42 * lit[..., None]) * m
    al = np.clip((1 - q) * 40, 0, 1) * np.clip((flat * .62 - y * flat) * 60, 0, 1); return trim(film(np.concatenate([c, al[..., None]], 2)))
def pine(seed, H=900, snow=.6):
    """A spruce: a dark trunk and rings of drooping branches made of small needle strokes, with snow lying on each."""
    r = np.random.default_rng(seed); W = int(H * .56); S = np.zeros((H, W, 4), np.float32); top = H * .03; foot = H * .97; cx = W / 2; tiers = 30
    ys = np.arange(H); w = np.clip((ys - top) / (foot - top), 0, 1) * H * .012 + 1
    for y in range(int(top), H - 4): x0, x1 = int(cx - w[y]), int(cx + w[y]) + 1; S[y, x0:x1, :3] = np.linspace(.05, .16, x1 - x0)[:, None] * np.array([1.1, .9, .75]); S[y, x0:x1, 3] = 1
    def stroke(xs, yy, col, a, th):
        for o in range(th):
            X, Y = np.clip(xs.astype(int), 0, W - 1), np.clip((yy + o).astype(int), 0, H - 1); S[Y, X, :3] = S[Y, X, :3] * (1 - a) + col * a; S[Y, X, 3] = np.maximum(S[Y, X, 3], a)
    for t in range(tiers):
        q = (t + .6) / tiers; y0 = top + (foot - top) * .93 * q ** 1.05; reach = H * .245 * q ** .82 * r.uniform(.70, 1.15)
        for depth in range(5): # from the back of the ring to the front
            for side in (-1, 1):
                for b in range(3):
                    L = reach * r.uniform(.45, 1.0) * (1 - .12 * depth * r.random()); n = max(6, int(L)); u = np.linspace(0, 1, n); droop = L * (.12 + .42 * r.random()); bx = cx + side * u * L; by = y0 + r.normal() * H * .011 + depth * H * .004 + droop * u ** 1.3 - L * .10 * np.sin(u * 3.1)
                    sun = (.55 + .45 * side) * (.55 + .12 * depth); base = np.array([.050, .085, .070]) * (.55 + 1.5 * sun)
                    for k in range(7): j = r.uniform(-1, 1, n); stroke(bx + j * 2, by + np.abs(r.normal(0, 1, n)) * (H * .012) * (1 - .55 * u), base * r.uniform(.7, 1.35), .75, 2)
                    if r.random() < snow: m = r.random(n) < .86; stroke(bx[m], (by - r.uniform(0, 3))[m], np.array([.80, .87, .98]) * (.55 + .5 * sun), .85, max(2, int(H * .0045)))
    im = Image.fromarray((np.clip(S, 0, 1) * 255).astype(np.uint8), 'RGBA'); return trim(im.filter(ImageFilter.GaussianBlur(.6)))
def cactus(seed, arms):
    H, W = 760, 420; r = np.random.default_rng(seed); S = np.zeros((H, W, 4), np.float32); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    def limb(path, rad):
        for (x0, y0), (x1, y1) in zip(path, path[1:]):
            L = np.hypot(x1 - x0, y1 - y0); tx, ty = (x1 - x0) / L, (y1 - y0) / L; u = np.clip((xx - x0) * tx + (yy - y0) * ty, 0, L); dx, dy = xx - x0 - u * tx, yy - y0 - u * ty; d = np.hypot(dx, dy); off = (dx * -ty + dy * tx) / rad * (1 if ty < 0 else -1); m = np.clip((rad - d) / 1.5, 0, 1)[..., None]
            nx = np.clip(off * (1 if abs(ty) > .5 else .3), -1, 1); lit = np.clip(nx * SUN[0] + np.sqrt(np.clip(1 - nx * nx, 0, 1)) * SUN[2] + .12, 0, 1); rib = .70 + .30 * np.cos(np.arcsin(np.clip(nx, -1, 1)) * 11); c = np.array([.40, .43, .27]) * (lit * rib * 1.35 + .28)[..., None] * (1 + .10 * noise(H, W, .05, 1, seed)[..., None]); S[..., :3] = S[..., :3] * (1 - m) + c * m; S[..., 3:4] = np.maximum(S[..., 3:4], m)
    for side, y, up in arms: limb([(210, y), (210 + side * 92, y - 14)], 24); limb([(210 + side * 92, y - 14), (210 + side * 96, y - up)], 25)
    limb([(210, 756), (212, 60)], 36); return trim(Image.fromarray((np.clip(S, 0, 1) * 255).astype(np.uint8), 'RGBA'))

def sky(top, low, glow, clouds, seed, name, cover=.0):
    W, H = 1536, 600; t = np.linspace(0, 1, H)[:, None, None]; a = np.array(top) * (1 - t ** .8) + np.array(low) * t ** .8; a = np.repeat(a, W, 1); X = np.linspace(0, 1, W)[None, :, None]; g = np.exp(-(((X - .78) / .32) ** 2)) * np.clip(t * 1.2 - .1, 0, 1); a = a * (1 - .5 * g) + np.array(glow) * .5 * g
    n = noise(H, W, .55, 2.1, seed, ax=2.6) + .5 * noise(H, W, .18, 1.8, seed + 1, ax=2.0); up = np.roll(n, 9, 0) - n; m = smooth(.25 - cover, 1.25 - cover, n)[..., None] * clouds * (.35 + .65 * np.sin(np.clip(t * 1.25, 0, 1) * 3.14)); a = a * (1 - m) + (np.array([.97, .95, .92]) - np.clip(up, -.2, .4)[..., None] * np.array([.55, .5, .42])) * m
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}-sky.webp', quality=84)
def save(im, name, q=80): im.save(f'{OUT}/{name}.webp', quality=q, method=6, alpha_quality=80)
def ground(a, name): Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=82)
def atlas(plants, name):
    W = 1024; sheet = Image.new('RGBA', (W, 1600)); x = y = row = 0; at = {}
    for n, im, m, px in sorted(plants, key=lambda p: -p[1].height / max(p[1].size) * p[3]):
        s = px / max(im.size); im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
        if x + im.width + 4 > W: x = 0; y += row + 4; row = 0
        sheet.alpha_composite(im, (x, y)); at[n] = [x, y, im.width, im.height, m]; x += im.width + 4; row = max(row, im.height)
    save(sheet.crop((0, 0, W, y + row)), f'{name}-plants', 84); f = 'src/data/plants.json'; d = json.load(open(f)); d = d if 'jungle' in d else {'jungle': d}; d[name] = at; json.dump(d, open(f, 'w'))
def blend(base, over): base.alpha_composite(over); return base

def desert():
    HAZE = (.93, .80, .64); SUNC, SKYC = (1.75, 1.36, .92), (.34, .42, .56)
    def dunes(nz, w, n, amp, seed, wob=.5):
        z = np.linspace(0, 1, nz)[:, None]; x = np.linspace(0, 1, w, endpoint=False)[None]; warp = noise(nz, w, .6, 3.2, seed, ay=.5) * wob + noise(nz, w, .2, 3, seed + 1, ay=.6) * .12; p = (x * n + warp + z * 1.7) % 1
        crest = .68; f = np.where(p < crest, smooth(0, 1, p / crest) ** 1.25, 1 - smooth(0, 1, (p - crest) / (1 - crest))); big = .55 + .45 * np.clip(noise(nz, w, .5, 3, seed + 2, ay=.5) + .3, -.6, 1); return amp * f * big
    def sand(h, seed, tone=(.80, .56, .35)): n = noise(*h.shape, .05, 1.0, seed); rip = np.sin(np.linspace(0, 1, h.shape[1], endpoint=False)[None] * 2 * np.pi * 260 + 9 * noise(*h.shape, .15, 2.4, seed + 1)) * .035; return np.array(tone) * (1 + .05 * n + rip)[..., None]
    h = ridged(220, 2048, .15, 6, 3, ay=.8) * 300 * (.35 + .65 * smooth(0, .8, np.linspace(1, 0, 220))[:, None]); r = np.array([.52, .36, .27]) * (1 + .15 * noise(220, 2048, .1, 1.4, 8))[..., None]; save(film(paint(h, r, 2048, 420, 2600, 1500, .05, SUNC, SKYC, HAZE, (.48, .74))), 'desert-range', 78)
    h = dunes(240, 2048, 5, 62, 11); save(film(paint(h, sand(h, 21), 2048, 420, 760, 520, .10, SUNC, SKYC, HAZE, (.26, .52))), 'desert-hills', 80)
    h = dunes(240, 2048, 4, 24, 31); im = film(paint(h, sand(h, 41, (.82, .54, .32)), 2048, 420, 260, 170, .11, SUNC, SKYC, HAZE, (.10, .30))); save(im, 'desert-far', 80)
    h = dunes(220, 2048, 3, 6.4, 51); im = film(paint(h, sand(h, 61, (.82, .52, .30)), 2048, 420, 84, 46, .11, SUNC, SKYC, HAZE, (.03, .14)))
    dry, sage = dye(tile['grass'], (.72, .56, .30), .15), bush((.47, .43, .28), ['sml1', 'sml2'], 24, .04); cac = [cactus(3, [(-1, 430, 240), (1, 330, 190)]), cactus(4, [(1, 420, 260)]), cactus(5, [])]; stones = [boulder((.60, .42, .28), s, .66, 0, .5) for s in (11, 12, 13)]
    top = [int(np.argmax(np.asarray(im)[:, x, 3] > 128)) for x in range(2048)]
    for i in range(46): x = rnd.uniform(0, 2048); y = rnd.uniform(top[int(x)] + 30, 412); k = .45 + .75 * (y - 150) / 260; p = [dry, sage, dry, stones[i % 3]][i % 4]; put(im, p, x, y + 4, (30 if p is dry else 46) * k * rnd.uniform(.8, 1.4), 0, .86)
    for x, k, j in ((250, 1, 0), (905, .8, 1), (1420, 1, 1), (1800, .75, 0)): put(im, cac[j], x, top[x] + 70 * k, 46 * k, 0, .92)
    save(im, 'desert-middle', 80)
    h = dunes(200, 2048, 3, 2.6, 71, .35); im = film(paint(h, sand(h, 81, (.80, .50, .28)), 2048, 460, 34, 15, .10, SUNC, SKYC, HAZE, (.0, .05))); top = [int(np.argmax(np.asarray(im)[:, x, 3] > 128)) for x in range(2048)]
    for i in range(70): x = rnd.uniform(0, 2048); y = rnd.uniform(top[int(x)] + 16, 456); k = .5 + .9 * (y - 230) / 230; p = [dry, dry, sage, stones[i % 3], dry][i % 5]; put(im, p, x, y + 6, (64 if p is dry else 120) * k * rnd.uniform(.7, 1.3), 0, .9)
    for x, k in ((420, 1.0), (1530, .62)): put(im, cac[int(x > 1000)], x, top[x] + 110, 112 * k, 0, .95)
    save(im, 'desert-near', 80); sky((.36, .56, .78), (.95, .83, .66), (1, .90, .68), .55, 5, 'desert', -.35)
    n = noise(512, 512, .06, .8, 2); x = np.linspace(0, 1, 512, endpoint=False)[None]; rip = np.sin(2 * np.pi * (x * 14 + .5 * noise(512, 512, .5, 2.6, 4) )) ; a = np.array([.74, .53, .34]) * (1 + .07 * n + .085 * rip + .07 * noise(512, 512, .5, 2.2, 6))[..., None]; ground(a, 'desert-road')
    a = np.array([.76, .55, .35]) * (1 + .06 * noise(512, 512, .05, .7, 12) + .15 * rip + .08 * noise(512, 512, .5, 2, 16))[..., None]; ground(a, 'desert-verge')
    atlas([('grass', trim(dry), .6, 210), ('fern', trim(dye(tile['grass'], (.60, .50, .28), .15)), .85, 210), ('bush', sage, 1.5, 300), ('shrub', bush((.52, .43, .26), ['sml1', 'pac1'], 18, .04), 1.1, 260), ('tall', cac[0], 4.2, 620), ('tall2', cac[1], 3.4, 520), ('stone', stones[0], 1.1, 230), ('stone2', stones[1], .7, 200)], 'desert')

def snow():
    HAZE = (.80, .87, .95); SUNC, SKYC = (1.34, 1.18, 1.00), (.46, .56, .74)
    def alps(nz, w, wave, amp, seed, metres, depth, rockline):
        env = .55 + .45 * np.clip(noise(nz, w, .5, 3, seed + 20, ay=.4) + .45, 0, 1); h = ridged(nz, w, wave, 7, seed) * amp * env; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * metres / w); gz = np.gradient(h, depth / nz, axis=0); st = np.hypot(gx, gz); m = smooth(rockline, rockline * 1.7, st + .35 * noise(nz, w, .05, 1.2, seed + 9))[..., None]
        return h, np.array([.92, .95, 1.0]) * (1 - m) + np.array([.26, .27, .31]) * (1 + .3 * noise(nz, w, .04, 1.1, seed + 11))[..., None] * m
    h, a = alps(300, 2048, .17, 860, 5, 3600, 2200, .95); save(film(paint(h, a, 2048, 470, 3600, 2200, .03, SUNC, SKYC, HAZE, (.34, .58))), 'snow-range', 80)
    h, a = alps(240, 2048, .16, 230, 45, 1500, 900, 1.0); n = noise(240, 2048, .06, 1.2, 77); wood = smooth(.0, .5, n + .7 - h / 120)[..., None] * .72; a = a * (1 - wood) + np.array([.12, .17, .17]) * wood; save(film(paint(h, a, 2048, 420, 1500, 900, .06, SUNC, SKYC, HAZE, (.26, .46))), 'snow-hills', 80)
    trees = [pine(s, 900, k) for s, k in ((1, .55), (2, .7), (3, .45), (4, .62))]; bare = pine(9, 700, .2)
    def wood(W, H, metres, depth, amp, seed, rows, haze, foot):
        h = (noise(160, W, .5, 3, seed, ay=.5) * .5 + .5) * amp; al = np.array([.90, .94, 1.0]) * (1 + .03 * noise(160, W, .05, 1, seed + 1))[..., None]; im = film(paint(h, al, W, H, metres, depth, .10, SUNC, SKYC, HAZE, (haze * .5, haze), foot)); px = W / metres
        for q, count, size in rows: # from far to near: q 0 is the far edge, 1 the near one
            for i in range(count):
                x = (i + rnd.uniform(.1, .9)) * W / count; y = H - (h[int(q * 159), int(x) % W] + foot + (1 - q) * depth * .10) * px; t = trees[rnd.integers(4)]; s = size * px * rnd.uniform(.55, 1.15); k = haze * (1 - q * .6); v = t.resize((max(2, int(s * t.width / t.height)), max(2, int(s))), Image.LANCZOS)
                b = np.asarray(v).astype(np.float32); b[..., :3] = b[..., :3] * (1 - k) + np.array(HAZE) * 255 * k; v = Image.fromarray(b.astype(np.uint8), 'RGBA'); v = v.transpose(Image.FLIP_LEFT_RIGHT) if False else v; wrap(im, v, int(x - v.width / 2), int(y - v.height * .975))
        return im
    save(wood(2048, 520, 170, 80, 9, 101, [(.0, 70, 15), (.25, 60, 16), (.5, 46, 17), (.75, 34, 17)], .50, 2), 'snow-far', 76)
    save(wood(2048, 470, 78, 30, 3.2, 121, [(.1, 24, 9.5), (.4, 15, 10), (.7, 9, 8.5), (.9, 8, 4.5)], .26, .6), 'snow-middle', 78)
    im = wood(2048, 430, 42, 12, 1.0, 141, [(.05, 7, 6.4), (.45, 4, 5.6), (.8, 3, 3.4), (.95, 5, 1.7)], .10, .2); st = [boulder((.40, .41, .44), s, .70, .62) for s in (31, 32, 33)]
    for i in range(16): put(im, st[i % 3], rnd.uniform(0, 2048), rnd.uniform(384, 426), rnd.uniform(50, 130))
    save(im, 'snow-near', 78); sky((.42, .58, .80), (.86, .90, .95), (1, .93, .82), .8, 15, 'snow', .15)
    n = .05 * noise(512, 512, .4, 2.2, 2) + .025 * noise(512, 512, .04, .6, 3); sp = (np.random.default_rng(4).random((512, 512)) > .996) * .12; ground(np.array([.86, .90, .96]) * (1 + n)[..., None] * .93 + sp[..., None], 'snow-road'); n = .06 * noise(512, 512, .5, 2.4, 12) + .02 * noise(512, 512, .04, .6, 13); ground(np.array([.88, .92, .98]) * (1 + n)[..., None] * .95, 'snow-verge')
    dead = frost(trim(dye(tile['grass'], (.50, .40, .26), .1)), .35)
    atlas([('tall', trees[0], 7.5, 760), ('tall2', trees[2], 5.2, 640), ('small', bare, 2.6, 420), ('grass', dead, .55, 200), ('bush', bush((.20, .25, .20), ['sml1', 'isl1'], 22, .15, .75), 1.3, 280), ('shrub', bush((.30, .24, .18), ['sml2'], 14, .1, .6), 1.0, 240), ('stone', st[0], 1.3, 240), ('stone2', st[1], .8, 200)], 'snow')

def canyon():
    HAZE = (.90, .72, .60); SUNC, SKYC = (1.66, 1.30, .94), (.34, .40, .54); TOP = 900
    def layers(step, seed): # colours of the rock from the bottom up, in slices of step / 8 metres, and how the layers dip
        r = np.random.default_rng(seed); n = TOP; k = np.repeat(r.normal(0, 1, n // 5 + 1), 5)[:n]; k = np.convolve(np.pad(k, 2, 'edge'), np.ones(3) / 3, 'same')[2:-2]; thin = r.normal(0, 1, n); pale = (np.repeat(r.random(n // 9 + 1), 9)[:n] > .80)[:, None]
        c = np.array([.66, .32, .19]) * (1 + .20 * k[:, None] * np.array([.8, 1.1, 1.3]) + .09 * thin[:, None]); return np.where(pale, np.array([.80, .58, .42]) * (1 + .08 * thin[:, None]), c), step / 8
    def cliff(h, W, H, metres, depth, tilt, step, seed, haze): col, size = layers(step, seed); return film(paint(h, np.full((*h.shape, 3), 1.0), W, H, metres, depth, tilt, SUNC, SKYC, HAZE, haze, crease=.5, wall=(col, size, step * 1.2 * (1 + noise(*h.shape, .6, 3, seed + 1)))))
    def mesas(nz, w, wave, steps, seed, flute):
        n = noise(nz, w, wave, 2.7, seed, ay=.8) + flute * .8 * noise(nz, w, .05, 2.4, seed + 3) + flute * 2.2 * np.abs(noise(nz, w, .10, 2.6, seed + 4)); h = np.zeros((nz, w))
        for at, high, soft in steps: h += high * smooth(at, at + soft, n) ** .8
        talus = np.clip(n + .8, 0, 1.6) * steps[0][1] * .28; return h + talus + steps[0][1] * .03 * noise(nz, w, .08, 2.2, seed + 6)
    h = mesas(260, 2048, .30, [(.05, 66, .10), (.32, 92, .07), (.60, 40, .05)], 7, .05); save(cliff(h, 2048, 440, 1500, 1100, .05, 26, 9, (.36, .62)), 'canyon-range', 80)
    h = mesas(260, 2048, .26, [(-.05, 24, .10), (.22, 32, .06), (.50, 16, .05)], 27, .06); save(cliff(h, 2048, 440, 560, 380, .07, 9, 9, (.18, .40)), 'canyon-hills', 82)
    h = mesas(260, 2048, .30, [(-.15, 7.5, .10), (.12, 9, .06), (.42, 6, .05)], 47, .07); save(cliff(h, 2048, 440, 200, 120, .09, 3.2, 9, (.07, .22)), 'canyon-far', 82)
    jun, sage, dry = bush((.25, .28, .17), ['isl1', 'isl2', 'sml1'], 34, .08), bush((.44, .44, .32), ['sml1', 'sml2'], 22, .1), dye(tile['grass'], (.70, .56, .32), .15); st = [boulder((.66, .33, .20), s, .70, 0, .8) for s in (51, 52, 53)]
    def bench(H, metres, depth, steps, seed, step, haze, count, size):
        h = mesas(220, 2048, .34, steps, seed, .06); im = cliff(h, 2048, H, metres, depth, .10, step, 9, (haze * .3, haze)); top = [int(np.argmax(np.asarray(im)[:, x, 3] > 128)) for x in range(2048)]; px = 2048 / metres
        for i in range(count):
            x = rnd.uniform(0, 2048); low = rnd.random() < .7; y = rnd.uniform(H - depth * .05 * px, H - 4) if low else top[int(x)] + 5; p, m = [(jun, 2.3), (sage, 1.0), (dry, .6), (st[i % 3], 1.3)][rnd.integers(4 if low else 3)]; put(im, p, x, y + 3, m * size * px * rnd.uniform(.7, 1.3), 0, .9)
        return im
    save(bench(460, 86, 44, [(-.10, 3.6, .08), (.18, 4.6, .05), (.48, 3.4, .04)], 67, 1.1, .12, 60, 1.0), 'canyon-middle', 82)
    save(bench(520, 40, 14, [(.05, 1.5, .07), (.34, 2.0, .05), (.66, 1.5, .04)], 87, .55, .03, 54, .9), 'canyon-near', 82); sky((.30, .52, .80), (.88, .86, .82), (1, .92, .78), .7, 25, 'canyon', -.25)
    a = np.array([.70, .40, .27]) * (1 + .10 * noise(512, 512, .05, .8, 2) + .10 * noise(512, 512, .5, 2, 3))[..., None]; ground(a, 'canyon-road'); q = np.linspace(0, 1, 512, endpoint=False)[:, None]; a = np.array([.68, .36, .23]) * (1 + .09 * np.sin(2 * np.pi * (q * 9 + .8 * noise(512, 512, .6, 2.6, 5))) + .08 * noise(512, 512, .06, 1, 7) + .08 * noise(512, 512, .5, 2, 8))[..., None]; ground(a, 'canyon-verge')
    atlas([('tall', jun, 2.8, 420), ('bush', sage, 1.2, 280), ('shrub', bush((.36, .36, .22), ['pac1', 'sml1'], 16, .08), 1.1, 250), ('grass', trim(dry), .55, 200), ('stone', st[0], 1.6, 280), ('stone2', st[1], .9, 220)], 'canyon')

for f in (desert, snow, canyon):
    if ONLY in (None, f.__name__): f(); print(f.__name__, 'done')
