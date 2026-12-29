"""The film tone curve of the 3D game, and clean edges for cut-out pictures."""
import numpy as np
from PIL import Image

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
