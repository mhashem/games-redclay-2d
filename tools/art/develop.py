"""Turns the raw pictures of trucks.mjs into sprites: film tone curve of the 3D game, clean edges, half size, webp.
Usage: python3 tools/art/develop.py <raw folder> <public/art>"""
import json, os, sys
import numpy as np
from PIL import Image

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
A = np.array([[.59719, .35458, .04823], [.076, .90834, .01566], [.0284, .13383, .83777]])
D = np.array([[1.60475, -.53108, -.07367], [-.10208, 1.10813, -.00605], [-.00327, -.07276, 1.07602]])

def film(x, exposure):
    x = (x * 1.18 * exposure) @ A.T
    x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081)
    x = np.clip(x @ D.T, 0, 1)
    l = x @ np.array([.2126, .7152, .0722])
    x = l[..., None] * .1 + x * .9
    x = x * (1 + l[..., None] * (np.array([1.04, 1, .93]) - 1))
    return np.clip(x, 0, 1) ** (1 / 2.2)

def sprite(path, W, H, exposure):
    a = np.fromfile(path, np.float32).reshape(H, W, 4)[::-1]
    a = np.nan_to_num(a, posinf=20, neginf=0); alpha = np.clip(a[..., 3:4], 0, 1); light = np.clip(a[..., :3], 0, 20)
    # average four pixels into one, weighted by how much of each is truck
    H2, W2 = H // 2, W // 2; box = lambda q: q[:H2 * 2, :W2 * 2].reshape(H2, 2, W2, 2, -1).mean((1, 3))
    toned = film(light / np.maximum(alpha, 1e-3), exposure); al = box(alpha); rgb = box(toned * alpha) / np.maximum(al, 1e-3)
    return Image.fromarray((np.concatenate([rgb, al], 2) * 255 + .5).astype(np.uint8), 'RGBA')

meta = {}
for f in sorted(os.listdir(RAW)):
    if not f.endswith('.json'): continue
    info = json.load(open(f'{RAW}/{f}')); me = meta[info['id']] = {}
    for name, o in info['out'].items():
        im = sprite(f"{RAW}/{info['id']}-{name}.f32", o['W'], o['H'], .92); b = im.getchannel('A').getbbox() or (0, 0, 1, 1)
        s = im.width / o['w']; im = im.crop(b); im.save(f"{OUT}/{info['id']}-{name}.webp", quality=86, method=6, alpha_quality=92)
        # metres from the frame's balance point: left edge, top edge, width, height
        me[name] = [round(v, 4) for v in (o['cx'] - o['w'] / 2 + b[0] / s, o['cy'] * np.cos(np.radians(8)) + o['h'] / 2 - b[1] / s, (b[2] - b[0]) / s, (b[3] - b[1]) / s)]
json.dump(meta, open('src/data/sprites.json', 'w'), indent=1)
print(json.dumps(meta, indent=0)[:1500])
