"""Turns the raw pictures of trucks.mjs into sprites. Each layer becomes three pictures the game puts together again: the light of the sky
on it (with its outline), the light of the sun on it, and the direction every spot faces.
Usage: python3 tools/art/develop.py <raw folder> <public/art>"""
import json, os, sys
import numpy as np
from PIL import Image

RAW, OUT = sys.argv[1], sys.argv[2]; SKY, SUN = 1.6, 4.0 # full scale of the two lights; src/view/rig.ts multiplies them back
SUNC, SKYC = np.array([8.2, 6.53, 4.39]) / 6.53, np.array([.86, 1.0, 1.02]) # colours of the 3D game's sun and sky, taken out

def load(name, o):
    a = np.fromfile(name, np.float32).reshape(o['H'], o['W'], 4)[::-1]; return np.nan_to_num(a, posinf=20, neginf=0)
def half(q): h, w = q.shape[0] // 2, q.shape[1] // 2; return q[:h * 2, :w * 2].reshape(h, 2, w, 2, -1).mean((1, 3))
def bleed(rgb, al, n=6): # colour under the soft edge, so scaling never mixes in black
    w = al.copy(); c = rgb * al
    for _ in range(n):
        for ax in (0, 1):
            for d in (1, -1): c = c + np.roll(c, d, ax) * .25; w = w + np.roll(w, d, ax) * .25
    return np.where(al > .98, rgb, c / np.maximum(w, 1e-4))
def picture(rgb, al=None): a = np.clip(rgb, 0, 1); a = a if al is None else np.concatenate([a, al], 2); return Image.fromarray((a * 255 + .5).astype(np.uint8), 'RGB' if al is None else 'RGBA')

meta = json.load(open('src/data/sprites.json')) # trucks that were not photographed again keep their pictures
for f in sorted(os.listdir(RAW)):
    if not f.endswith('.json'): continue
    info = json.load(open(f'{RAW}/{f}')); me = meta.setdefault(info['id'], {})
    for name, o in info['out'].items():
        path = f"{RAW}/{info['id']}-{name}"; full, sky = load(path + '-all.f32', o), load(path + '-sky.f32', o); al = half(np.clip(full[..., 3:4], 0, 1)); part = np.maximum(al, 1e-3)
        a = half(np.clip(sky[..., :3], 0, 20)) / part / SKYC; b = half(np.clip(full[..., :3] - sky[..., :3], 0, 20)) / part / SUNC
        if info['id'].startswith('clash') and name.startswith('body'): # the sky in the side windows: soft slanting bands, on glass only
            H, W = al.shape[:2]; yy, xx = np.mgrid[0:H, 0:W] * (o['w'] / W); fwd, up = xx + o['cx'] - o['w'] / 2, o['cy'] + o['h'] / 2 - yy; pane = ((al[..., 0] > .45) & (al[..., 0] < .90)) | ((info['id'] == 'clash') & (fwd > -2.08) & (fwd < -1.40) & (up > .505) & (up < .965) & (a.max(2) < .06)); s = fwd * .80 - up * .62; band = np.exp(-((np.mod(s + .28, .92) - .30) / .085) ** 2) + .55 * np.exp(-((np.mod(s + .28, .92) - .52) / .028) ** 2)
            a = a + ((.030 + .20 * band) * pane * np.clip(.35 + (up - .3) * 1.1, .2, 1.1))[..., None] * np.array([.92, 1.0, 1.08])
        im = picture(al.repeat(3, 2), al); box = im.getchannel('A').point(lambda v: 255 if v > 3 else 0).getbbox() or (0, 0, 1, 1); s = im.width / o['w']; to = f"{OUT}/{info['id']}-{name}"
        picture(bleed(np.clip(a / SKY, 0, 1) ** (1 / 2.2), al), al).crop(box).save(to + '.webp', quality=86, method=6, alpha_quality=92, exact=True)
        picture(bleed(np.clip(b / SUN, 0, 1) ** (1 / 2.2), al)).crop(box).save(to + '-sun.webp', quality=84, method=6)
        if name == 'body0' or not name.startswith('body'):
            n = load(path + '-face.f32', o); v = half(n[..., :3] * np.clip(n[..., 3:4], 0, 1)) / part * 2 - 1; v = np.stack([v[..., 2], v[..., 1], -v[..., 0]], 2) # right, up, towards the viewer
            q = picture(bleed(v / np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-3) * .5 + .5, al)).crop(box); q.resize((max(1, q.width // 2), max(1, q.height // 2)), Image.LANCZOS).save(to.replace('body0', 'body') + '-face.webp', quality=88, method=6)
        if 'well' in info['out'] and not name.startswith(('body', 'wheel')): # these are drawn as plain pictures: both lights in one, the sun low, for they lie in the shade of the body
            c = a * np.array([.46, .47, .47]) * 2.3 + b * .50 * np.array([1.25, 1.0, .72]); c = c * 1.0856; c = np.clip((c * (c + .0246) - .00009) / (c * (.98 * c + .433) + .238), 0, 1); picture(bleed(c ** (1 / 2.2), al), al).crop(box).save(to + '.webp', quality=88, method=6, alpha_quality=92, exact=True)
        me[name] = [round(float(v), 4) for v in (o['cx'] - o['w'] / 2 + box[0] / s, o['cy'] + o['h'] / 2 - box[1] / s, (box[2] - box[0]) / s, (box[3] - box[1]) / s)] # metres from the balance point: left, top, width, height
json.dump(meta, open('src/data/sprites.json', 'w'), indent=1); print({k: v['body0'] for k, v in meta.items()})
