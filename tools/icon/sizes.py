"""Writes the logo of the game in every size that is needed: logo.png (round, for GitHub and Android's cut-out icons) and square.png (stores, iPhone, browser).
The logo itself is never changed, only laid on a ground where a see-through edge is not allowed.   python tools/icon/sizes.py"""
import os
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); GROUND = (18, 48, 31)  # the dark green of the game, --leaf
logo = Image.open(f'{ROOT}/tools/icon/logo.png').convert('RGBA'); logo = logo.crop(logo.getchannel('A').getbbox())

def on(size, share, ground=GROUND):
    """The logo in the middle of a square, `share` of its width."""
    k = size * share / max(logo.size); small = logo.resize((round(logo.width * k), round(logo.height * k)), Image.LANCZOS)
    o = Image.new('RGBA', (size, size), (*ground, 255) if ground else (0, 0, 0, 0)); o.alpha_composite(small, ((size - small.width) // 2, (size - small.height) // 2)); return o

square = Image.open(f'{ROOT}/tools/icon/square.png').convert('RGB'); full = lambda size: square.resize((size, size), Image.LANCZOS)
for size in (1024, 512): full(size).save(f'{ROOT}/store/icon-{size}.png', optimize=True)
for size in (64, 180, 192, 512): full(size).quantize(256, dither=Image.Dither.FLOYDSTEINBERG).save(f'{ROOT}/public/icon-{size}.png', optimize=True)  # browser tab, iPhone, and the shortcut on Android
on(512, 0.72).convert('RGB').quantize(256).save(f'{ROOT}/public/icon-round.png', optimize=True)  # for phones that cut it to a circle
on(480, 1, None).save(f'{ROOT}/store/logo-480.png', optimize=True)  # top of the README
# The picture that a link to the repository shows; set by hand under Settings, Social preview
wide = Image.new('RGBA', (1280, 640), (*GROUND, 255)); wide.alpha_composite(on(600, 1, None), (340, 20)); wide.convert('RGB').save(f'{ROOT}/store/github-preview.png', optimize=True)
# Android cuts the icon to a circle, a square or a drop. Only a circle of 66 of its 108 parts is always seen, so the whole logo stays inside that
app = f'{ROOT}/android/app/src/main/res'
for name, dots in (('mdpi', 108), ('hdpi', 162), ('xhdpi', 216), ('xxhdpi', 324), ('xxxhdpi', 432)) if os.path.isdir(app) else ():
    folder = f'{app}/mipmap-{name}'; os.makedirs(folder, exist_ok=True); on(dots, 0.62, None).save(f'{folder}/ic_launcher_logo.webp', quality=95)
