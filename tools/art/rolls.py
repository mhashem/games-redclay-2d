"""Puts the pictures of rolls.mjs for one truck and paint on one sheet. Usage: python3 tools/art/rolls.py <raw folder> <public/art>"""
import json, os, sys
from PIL import Image
from film import sprite

RAW, OUT = sys.argv[1:3]; info = json.load(open(f'{RAW}/info.json')); W = 2760; cut = []
for a in info['angles']:
    im = sprite(f'{RAW}/{a}.f32', info['W'], info['H'], .92); b = im.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox(); s = im.width / info['w']
    # metres from the balance point: left edge, top edge, width, height
    cut.append((a, im.crop(b), [round(v, 4) for v in (info['cx'] - info['w'] / 2 + b[0] / s, info['h'] / 2 - b[1] / s, (b[2] - b[0]) / s, (b[3] - b[1]) / s)]))
x = y = row = 0; at = {}
for a, im, m in cut:
    if x + im.width + 2 > W: x = 0; y += row + 2; row = 0
    at[a] = [x, y, im.width, im.height, *m]; x += im.width + 2; row = max(row, im.height)
sheet = Image.new('RGBA', (W, y + row))
for a, im, m in cut: sheet.paste(im, tuple(at[a][:2]))
sheet.save(f"{OUT}/{info['id']}-roll{info['paint']}.webp", quality=74, method=6, alpha_quality=80)
f = 'src/data/rolls.json'; data = json.load(open(f)) if os.path.exists(f) else {}
if info['paint'] == 0: data[info['id']] = at; json.dump(data, open(f, 'w'), separators=(',', ':'), sort_keys=True)
print(info['id'], sheet.size, os.path.getsize(f"{OUT}/{info['id']}-roll{info['paint']}.webp") // 1024, 'KB')
