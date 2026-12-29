"""Turns the raw pictures of trucks.mjs into sprites: film tone curve of the 3D game, clean edges, half size, webp.
Usage: python3 tools/art/develop.py <raw folder> <public/art>"""
import json, os, sys
import numpy as np
from film import sprite

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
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
