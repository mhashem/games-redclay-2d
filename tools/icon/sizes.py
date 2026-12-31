"""Writes the logo of the game, tools/icon/logo.png, in every size that is needed: page, stores, GitHub and Android app.
The logo itself is never changed, only laid on a ground where a see-through edge is not allowed.   python tools/icon/sizes.py"""
import os
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); GROUND = (18, 48, 31)  # the dark green of the game, --leaf
logo = Image.open(f'{ROOT}/tools/icon/logo.png').convert('RGBA'); logo = logo.crop(logo.getchannel('A').getbbox())

def on(size, share, ground=GROUND):
    """The logo in the middle of a square, `share` of its width."""
    k = size * share / max(logo.size); small = logo.resize((round(logo.width * k), round(logo.height * k)), Image.LANCZOS)
    o = Image.new('RGBA', (size, size), (*ground, 255) if ground else (0, 0, 0, 0)); o.alpha_composite(small, ((size - small.width) // 2, (size - small.height) // 2)); return o

for size in (1024, 512): on(size, 0.94).convert('RGB').save(f'{ROOT}/store/icon-{size}.png', optimize=True)
on(180, 0.94).convert('RGB').save(f'{ROOT}/public/icon-180.png', optimize=True)  # iPhone home screen: no see-through edge
on(64, 1, None).save(f'{ROOT}/public/icon-64.png', optimize=True)
on(480, 1, None).save(f'{ROOT}/store/logo-480.png', optimize=True)  # top of the README
# The picture that a link to the repository shows; set by hand under Settings, Social preview
wide = Image.new('RGBA', (1280, 640), (*GROUND, 255)); wide.alpha_composite(on(600, 1, None), (340, 20)); wide.convert('RGB').save(f'{ROOT}/store/github-preview.png', optimize=True)
# Android cuts the icon to a circle, a square or a drop. Only a circle of 66 of its 108 parts is always seen, so the whole logo stays inside that
app = f'{ROOT}/android/app/src/main/res'
for name, dots in (('mdpi', 108), ('hdpi', 162), ('xhdpi', 216), ('xxhdpi', 324), ('xxxhdpi', 432)) if os.path.isdir(app) else ():
    folder = f'{app}/mipmap-{name}'; os.makedirs(folder, exist_ok=True); on(dots, 0.62, None).save(f'{folder}/ic_launcher_logo.webp', quality=95)
