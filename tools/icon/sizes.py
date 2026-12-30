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
