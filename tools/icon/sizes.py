"""Finishes the photograph of tools/icon/crawler.py and writes it in the sizes of the game and of the app stores.
python tools/icon/sizes.py --letters   unpacks the two fonts next to this file first
python tools/icon/sizes.py photo.png"""
import sys, glob, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
if sys.argv[1] == '--letters':
    from fontTools.ttLib import TTFont
    for name, out in (('saira-condensed-latin-700-normal', 'sc'), ('saira-stencil-one-latin-400-normal', 'st')):
        f = TTFont(glob.glob(f'{ROOT}/node_modules/@fontsource/**/{name}.woff2', recursive=True)[0]); f.flavor = None; f.save(f'{HERE}/{out}.ttf')
else:
    from PIL import Image, ImageEnhance, ImageFilter
    full = ImageEnhance.Contrast(ImageEnhance.Color(Image.open(sys.argv[1]).convert('RGB')).enhance(1.30)).enhance(1.05)
    for size, folder in ((1024, 'store'), (512, 'store'), (180, 'public'), (64, 'public')):
        small = full.resize((size, size), Image.LANCZOS); small = small.filter(ImageFilter.UnsharpMask(0.6, 60, 0)) if size < 200 else small
        small.save(f'{ROOT}/{folder}/icon-{size}.png', optimize=True)
    # Android cuts the icon to a circle, a square or a drop, and shows only the middle two thirds. So the photograph is laid small enough that
    # the whole truck stays in, and its own sand and sky, mirrored and out of focus, go on to the edges
    res = f'{ROOT}/android/app/src/main/res'
    for name, dots in (('mdpi', 108), ('hdpi', 162), ('xhdpi', 216), ('xxhdpi', 324), ('xxxhdpi', 432)):
        inner = round(dots * 0.62); photo = full.resize((inner, inner), Image.LANCZOS); wide = Image.new('RGB', (inner * 3, inner * 3))
        for i in range(3):
            for j in range(3):
                tile = photo if i == 1 else photo.transpose(Image.FLIP_LEFT_RIGHT); tile = tile if j == 1 else tile.transpose(Image.FLIP_TOP_BOTTOM); wide.paste(tile, (i * inner, j * inner))
        a = inner + inner // 2 - dots // 2; back = wide.filter(ImageFilter.GaussianBlur(dots / 26)).crop((a, a, a + dots, a + dots)); mask = Image.new('L', (dots, dots), 0); e = (dots - inner) // 2; soft = round(dots * 0.03)
        mask.paste(255, (e + soft, e + soft, e + inner - soft, e + inner - soft)); mask = mask.filter(ImageFilter.GaussianBlur(soft / 2)); front = Image.new('RGB', (dots, dots)); front.paste(photo, (e, e)); back.paste(front, (0, 0), mask)
        os.makedirs(f'{res}/mipmap-{name}', exist_ok=True); back.save(f'{res}/mipmap-{name}/ic_launcher_photo.webp', quality=92)
