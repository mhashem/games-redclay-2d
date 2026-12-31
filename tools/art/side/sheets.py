"""Pictures for approval: every vehicle alone, in its land, all on one sheet; every wheel alone and on one sheet.
python sheets.py <raw folder> <out folder>    The raw folder holds the photographs of render.py and scene-*.png with scenes.json."""
import sys, json, os, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import ink
RAW, OUT = sys.argv[1], sys.argv[2]; F = os.environ['SIDE_FONTS']; font = lambda s, f='sc.ttf': ImageFont.truetype(f'{F}/{f}', s); PAPER, DARK, SOFT, LINE = (238, 226, 204), (40, 30, 24), (96, 78, 62), (206, 190, 162)
CARS = [('crawler', 'Rock Spider', 'Rock crawler', ['4x4, locked front and rear', '40 in tyres, very low gears', 'Best at: rocks, slowly']), ('rally', 'Gravel Fox', 'Rally car', ['All-wheel drive, no low range', '1.6 turbo, 5 quick gears', 'Best at: fast gravel']),
 ('buggy', 'Sand Hopper', 'Dune buggy', ['Rear-wheel drive, engine behind', 'Paddle tyres, long travel', 'Best at: dunes']), ('utv', 'Ranch Hand', 'UTV', ['2WD or 4WD, belt drive, high and low', '25 in tyres, 10 in travel', 'Best at: light, goes anywhere']),
 ('monster', 'Big Rumble', 'Monster truck', ['4x4, 66 in tyres, 1,500 hp', 'Nitrogen dampers, 30 in travel', 'Best at: rolls over obstacles']), ('baja', 'Dust Chaser', 'Baja truck', ['Rear-wheel drive, solid rear axle', '26 in travel front, 31 in rear', 'Best at: flat out over whoops']),
 ('mog', 'Iron Goat', 'High-clearance truck', ['4x4 on demand, three locks', 'Portal axles, 8 gears plus crawler', 'Best at: deep mud, snow, water'])]
WHEELS = [('w_crawler', 'Rock crawler', '40 x 13.5', 'rim 17 in, beadlock', 'all four'), ('w_rally', 'Rally car', '215/65 R 15', 'rim 15 in, gravel', 'all four'), ('w_paddle', 'Dune buggy, rear', '32 in paddle', 'rim 15 in', 'driven'), ('w_sandfront', 'Dune buggy, front', '28 in ribbed', 'rim 15 in', 'steers'),
 ('w_utv', 'UTV', '25 x 10-12', 'rim 12 in, steel', 'all four'), ('w_monster', 'Monster truck', '66 x 43-25', 'rim 25 in', 'all four'), ('w_baja', 'Baja truck', '40 x 13.5', 'rim 17 in, beadlock', 'all four'), ('w_mog', 'High-clearance truck', '395/85 R 20', 'rim 20 in, portal hub', 'all four')]
def cut(name):
    im, info = ink.picture(RAW, name); q = Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA'); return q, info
def fit(q, w=None, h=None, k=None): k = k or min(*(v for v in ((w or 1e9) / q.width, (h or 1e9) / q.height))); p = Image.fromarray(premul(np.asarray(q).astype(np.float32) / 255, 1)); p = p.resize((max(1, round(q.width * k)), max(1, round(q.height * k))), Image.LANCZOS); return Image.fromarray(premul(np.asarray(p).astype(np.float32) / 255, 0))
def premul(a, on): a = a.copy(); a[..., :3] = a[..., :3] * a[..., 3:] if on else a[..., :3] / np.maximum(a[..., 3:], 1e-3); return (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
def trim(q): b = q.getchannel('A').point(lambda v: 255 if v > 3 else 0).getbbox(); return q.crop(b), b
def shadow(size, spots, strength=150, blur=14): # soft dark under tyres and belly
    m = Image.new('L', size, 0); d = ImageDraw.Draw(m); [d.ellipse(s, fill=strength) for s in spots]; m = m.filter(ImageFilter.GaussianBlur(blur)); s = Image.new('RGBA', size, (30, 18, 10, 0)); s.putalpha(m); return s
def main():
    os.makedirs(OUT, exist_ok=True); full, meta, table = {}, {}, []
    for n, *_ in CARS:
        q, i = cut(n); t, b = trim(q); full[n], meta[n] = t, {**i, 'box': b, 'ground': (i['z0'] + i['H']) * i['dots']}; fit(t, w=1600).save(f'{OUT}/{n}.png')
        # Measured in the finished picture, at the height of the hubs: from the back of the rear tyre to the front of the front tyre, and the tyre's own height
        a = np.asarray(q.getchannel('A')); d = i['dots']; g = meta[n]['ground']; low = np.where(a[round(g - .035 * d)] > 128)[0]; runs = np.split(low, np.where(np.diff(low) > .3 * d)[0] + 1); mids = [(r[0] + r[-1]) / 2 for r in (runs[0], runs[-1])]; table.append((n, i['wheelbase'], (mids[1] - mids[0]) / d, i['tyre']))
    for n, w, got, tyre in table: print(f'{n}: wheelbase wanted {w:.3f} m, in the picture {got:.3f} m; tyres {tyre}; tyre to wheelbase {tyre[1] / w:.3f}')
    scenes = json.load(open(f'{RAW}/scenes.json')) if os.path.exists(f'{RAW}/scenes.json') else {}
    for n, s in scenes.items():
        bg = Image.open(f'{RAW}/scene-{n}.png').convert('RGBA'); i = meta[n]; k = s['zoom'] / i['dots']; q = fit(full[n], k=k); x0 = 800 + (i['x0'] + i['box'][0] / i['dots']) * s['zoom']; y0 = 690 - (i['ground'] - i['box'][1]) * k + .02 * s['zoom'] - (s['front'] + s['rear']) / 2 * s['zoom']; Z = s['zoom']; L = i['wheelbase']; y = 690 - (s['front'] + s['rear']) / 2 * Z
        bg.alpha_composite(shadow(bg.size, [(800 - (L / 2 + .7) * Z, y - .02 * Z, 800 + (L / 2 + .7) * Z, y + .12 * Z)] + [(800 + e * L / 2 * Z - .38 * i['tyre'][1] * Z, y - .035 * Z, 800 + e * L / 2 * Z + .38 * i['tyre'][1] * Z, y + .07 * Z) for e in (-1, 1)], 125, 9)); bg.alpha_composite(q, (round(x0), round(y0))); bg.convert('RGB').save(f'{OUT}/scene-{n}.jpg', quality=92)
    # ---- One sheet: two columns, then all at one scale ----
    W, C, H = 1800, 900, 760; S = Image.new('RGB', (W, 150 + H * 3 + 520 + 900), PAPER); d = ImageDraw.Draw(S); d.text((50, 38), 'RED CLAY RUN 2D: NEW VEHICLES', font=font(74), fill=DARK)
    for j, (n, name, kind, facts) in enumerate(CARS):
        x, y = (j % 2) * C, 150 + (j // 2) * H; wide = j == 6; HH = 520 if wide else H; cw = W if wide else C; q = fit(full[n], w=(C if not wide else 1080) - 70, h=430); d.rectangle((x + 14, y + 10, x + cw - 14, y + HH - 14), fill=(245, 236, 218), outline=LINE, width=3)
        bx = x + (C - q.width) // 2 if not wide else 40; gy = y + 470; s = shadow(S.size, [(bx + 20, gy - 10, bx + q.width - 20, gy + 12)], 110, 8); S.paste(s, (0, 0), s); S.paste(q, (bx, gy - q.height), q); tx, ty = (x + 44, y + 492) if not wide else (1180, y + 150)
        d.text((tx, ty), name, font=font(66), fill=DARK); d.text((tx + d.textlength(name, font=font(66)) + 22, ty + 22) if not wide else (tx, ty + 74), kind, font=font(42), fill=(181, 68, 31)); [d.text((tx, ty + (80 if not wide else 140) + i * 52), f, font=font(43), fill=SOFT) for i, f in enumerate(facts)]
    y = 150 + H * 3 + 520 + 20; d.text((50, y), 'ALL AT ONE SCALE', font=font(60), fill=DARK); K = 90; rows = [['utv', 'crawler', 'rally', 'buggy'], ['baja', 'monster', 'mog']]; gy = y + 90
    for row, hh in zip(rows, (270, 390)):
        gy += hh; w = [full[n].width * K / meta[n]['dots'] for n in row]; gap = (W - 80 - sum(w)) / max(1, len(row) - 1); x = 40; d.line((30, gy, W - 30, gy), fill=(150, 126, 98), width=4)
        for n, ww in zip(row, w): q = fit(full[n], k=K / meta[n]['dots']); S.paste(q, (round(x), gy - q.height + 2), q); label = dict((c[0], c[2]) for c in CARS)[n]; d.text((x + ww / 2 - d.textlength(label, font=font(36)) / 2, gy + 8), label, font=font(36), fill=SOFT); x += ww + gap
        gy += 50
    d.line((50, gy + 14, 50 + K, gy + 14), fill=DARK, width=6) if gy + 30 < S.height else None; S.save(f'{OUT}/vehicles-sheet.png', optimize=True)
    # ---- Wheels ----
    K = 300; cols = [['w_monster', 'w_mog'], ['w_baja', 'w_crawler'], ['w_paddle', 'w_sandfront'], ['w_rally', 'w_utv']]; info = {w[0]: w for w in WHEELS}; S = Image.new('RGB', (1800, 2920), PAPER); d = ImageDraw.Draw(S); d.text((50, 38), 'THE WHEELS, ALL AT ONE SCALE', font=font(74), fill=DARK); y = 150
    for row in cols:
        qs = {}
        for n in row: q, i = cut(n); t, _ = trim(q); fit(t, w=1200).save(f'{OUT}/wheel-{n[2:]}.png'); qs[n] = (fit(t, k=K / i['dots']), i)
        hh = max(max(q.height for q, _ in qs.values()) + 60, 300)
        for j, n in enumerate(row): x = j * 900; q, i = qs[n]; d.rectangle((x + 14, y + 8, x + 886, y + hh + 6), fill=(245, 236, 218), outline=LINE, width=3); S.paste(q, (x + 40, y + (hh - q.height) // 2 + 6), q); _, a, size, rim, use = info[n]; tx = x + 60 + q.width; ty = y + hh // 2 - 118; big = 50 if tx + d.textlength(a, font=font(50)) < x + 880 else 40; d.text((tx, ty), a, font=font(big), fill=DARK); [d.text((tx, ty + 62 + 48 * r), s, font=font(40), fill=c) for r, (s, c) in enumerate(((size, (181, 68, 31)), (rim, SOFT), (f"{i['tyre'][0] * 100:.0f} cm high, {use}", SOFT)))]
        y += hh + 14
    S.crop((0, 0, 1800, y + 20)).save(f'{OUT}/wheels-sheet.png', optimize=True)
if __name__ == '__main__': main()
