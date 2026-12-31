"""Puts the photographs of render.py together: light in soft steps like paint, then lines of ink where one thing ends and another begins.
python ink.py <raw folder> <name> <out.png> [width]    makes one picture on transparent ground"""
import sys, json, numpy as np, OpenEXR
from PIL import Image
from scipy import ndimage as nd
def layers(path):
    out = {}
    for p in OpenEXR.File(path).parts:
        for n, c in p.channels.items(): out[n.replace('ViewLayer.', '')] = np.nan_to_num(c.pixels.astype(np.float32), posinf=50, neginf=0)
    return out
def film(x): # the same film as src/view/rig.ts
    A = np.array([[.59719, .35458, .04823], [.076, .90834, .01566], [.0284, .13383, .83777]]); B = np.array([[1.60475, -.53108, -.07367], [-.10208, 1.10813, -.00605], [-.00327, -.07276, 1.07602]])
    x = x * 1.0856 @ A.T; x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081); return np.clip(x @ B.T, 0, 1)
def steps(l, at, soft): # light in tones: flat in each, short soft passages between them
    out = np.zeros_like(l); prev = 0
    for edge, tone in at: out += (tone - prev) * np.clip((l - edge) / soft + .5, 0, 1); prev = tone
    return out
def picture(raw, name, sun=1.0, sky=1.0, ink=1.0, part=''):
    t = f'{raw}/{name}' + (f'-{part}' if part else ''); info = json.load(open(t + '.json')); a, b, m = layers(t + '-sun.exr')['Combined'], layers(t + '-sky.exr')['Combined'], layers(t + '-map.exr'); al = a[..., 3]; alb = np.maximum(m['Diffuse Color'][..., :3], .012); d = info['dots']
    cov = np.maximum(al, 1e-3)[..., None]; A, B = a[..., :3] / cov, b[..., :3] / cov
    # Painted light: how much light falls on a spot, in steps, times its colour; what glitters on metal and paint stays as photographed
    li = A.max(2) / np.maximum(alb.max(2), .05); g = steps(np.sqrt(np.clip(li, 0, 4)), [(.16, .30), (.55, .78), (1.02, 1.12), (1.45, 1.55)], .16) ** 2; mix = .55; k = np.where(li > 1e-3, (g * (1 - .0) / np.maximum(li, 1e-3)) * mix + (1 - mix), 1); k = np.clip(k, .3, 2.2)
    c = A * k[..., None] * np.array([1.22, 1.0, .78]) * 1.10 * sun + B * np.array([.92, 1.0, 1.10]) * 1.12 * sky
    rgb = film(c * 1.08) ** (1 / 2.2); l = rgb.mean(2, keepdims=True); rgb = np.clip(l + (rgb - l) * 1.12, 0, 1)
    # Ink. Thing against thing by distance and number, folds by direction. Thick outside, thin inside, thicker where the near one stands far in front
    ix, z, n = np.round(m['Object Index.X' if 'Object Index.X' in m else 'Object Index']), np.minimum(m['Depth.Z' if 'Depth.Z' in m else 'Depth'], 40), np.stack([m[f'Normal.{q}'] for q in 'XYZ'], 2)
    edge = np.zeros_like(z); deep = np.zeros_like(z); fold = np.zeros_like(z)
    for ax in (0, 1):
        for s in (1, -1): dz = np.roll(z, s, ax) - z; deep = np.maximum(deep, np.clip((dz - .035) / .10, 0, 1)); edge = np.maximum(edge, ((np.roll(ix, s, ax) != ix) & (dz > .003)).astype(np.float32)); fold = np.maximum(fold, np.clip((1 - (np.roll(n, s, ax) * n).sum(2) - .35) / .5, 0, 1) * (np.abs(dz) < .03))
    def fat(e, w): r = max(.6, w * d / 2); q = int(np.ceil(r)); yy, xx = np.mgrid[-q:q + 1, -q:q + 1]; K = np.clip(r + .5 - np.hypot(xx, yy), 0, 1); return nd.grey_dilation(e, footprint=K > 0, structure=np.where(K > 0, K - 1, -9))
    line = np.maximum.reduce([np.clip(fat(deep, .010), 0, 1) * .95, np.clip(fat(edge, .0055), 0, 1) * .72, nd.gaussian_filter(fold, .6) * .42]); line = np.clip(nd.gaussian_filter(line, .55), 0, 1) * ink
    INK = np.array([.055, .042, .036]); rgb = rgb * (1 - line[..., None]) + INK * line[..., None]
    solid = np.clip(al, 0, 1); r = .016 * d; dist = nd.distance_transform_edt(solid < .5); rim = np.clip(r / 2 + .5 - dist, 0, 1); total = np.maximum(solid, rim); rgb = np.where(solid[..., None] > .02, rgb * solid[..., None] + INK * (1 - solid[..., None]), INK)
    return np.dstack([rgb, total]).astype(np.float32), info
def save(im, path, width=None):
    q = Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA'); b = q.getchannel('A').point(lambda v: 255 if v > 3 else 0).getbbox(); q = q.crop(b)
    if width: p = Image.fromarray(np.asarray(q)); q = p.resize((width, round(p.height * width / p.width)), Image.LANCZOS)
    q.save(path); return q, b
if __name__ == '__main__':
    im, info = picture(sys.argv[1], sys.argv[2]); q, b = save(im, sys.argv[3], int(sys.argv[4]) if len(sys.argv) > 4 else None); print(q.size)
    if len(sys.argv) > 5: g = Image.new('RGB', q.size, (238, 226, 204)); g.paste(q, (0, 0), q); g.save(sys.argv[5])
