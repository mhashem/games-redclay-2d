"""Pencils for the drawn vehicles: tubes, plates, coils, engines, in the style and the light of the designer's sheets.
Everything is in pixels of the vehicle's canvas, 400 to the metre, y downwards."""
import math, re
INK, IRON, PALE, CREAM = '#1b181b', '#48464a', '#98938b', '#fff3d5'
RED = ('#a8231f', '#ef7a66')

def lerp(p, q, k): return (p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k)
def d(points, close=False): return 'M' + 'L'.join(f'{x:g} {y:g}' for x, y in points) + ('Z' if close else '')

def path(p, fill='none', w=4.5, stroke=INK, more=''): return f'<path d="{p}" fill="{fill}" stroke="{stroke}" stroke-width="{w:g}" {more}/>'
def rect(x, y, w, h, fill, r=4, s=4.5, turn=0): return f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" rx="{r}" fill="{fill}" stroke="{INK}" stroke-width="{s:g}"' + (f' transform="rotate({turn} {x + w / 2:g} {y + h / 2:g})"' if turn else '') + '/>'
def disc(x, y, r, fill='url(#steel)', s=4): return f'<circle cx="{x:g}" cy="{y:g}" r="{r:g}" fill="{fill}" stroke="{INK}" stroke-width="{s:g}"/>'
def bolt(x, y, r=4.5): return disc(x, y, r, 'url(#silver)', 1.8) + disc(x, y, r * 0.35, INK, 0)
def text(t, x, y, size, fill=CREAM, squeeze=0.78): return f'<g transform="translate({x:g} {y:g}) skewX(-10) scale({squeeze} 1)"><text text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="{size:g}" fill="{fill}">{t}</text></g>'

def tubes(lines, w=20, colour=IRON, light=PALE):
    """A welded frame: first every outline, then every tube, then the light on top, so tubes that meet grow together."""
    s = ' '.join(l if isinstance(l, str) else d(l) for l in lines)
    return path(s, w=w + 7, stroke=INK) + path(s, w=w, stroke=colour) + f'<g transform="translate(0 {-w * 0.24:g})">' + path(s, w=max(1.6, w * 0.17), stroke=light) + '</g>'
def rod(p, q, w, fill='url(#silver)', s=3.5):
    """A straight round part, shaded across: fill is a gradient that runs from its upper to its lower edge."""
    l, a = math.hypot(q[0] - p[0], q[1] - p[1]), math.degrees(math.atan2(q[1] - p[1], q[0] - p[0])); a, p = (a, p) if -90 <= a <= 90 else (a + 180, q)
    return f'<g transform="translate({p[0]:g} {p[1]:g}) rotate({a:.3f})"><rect x="0" y="{-w / 2:g}" width="{l:g}" height="{w:g}" rx="{min(5, w * 0.2):g}" fill="{fill}" stroke="{INK}" stroke-width="{s}"/></g>'
def eye(p, r=14): return disc(*p, r, 'url(#steel)', 3.5) + disc(*p, r * 0.5, 'url(#silver)', 1.8) + disc(*p, r * 0.18, INK, 0)

def coilover(top, low, w=44, turns=9, spring='#df3020', shine='#ffc398', until=0.66, eyes=13):
    """Body and coil hang from the top, the bright rod comes out below."""
    out = rod(lerp(top, low, 0.45), low, w * 0.36) + rod(lerp(top, low, 0.05), lerp(top, low, until), w * 0.62, 'url(#steel)')
    l = math.hypot(low[0] - top[0], low[1] - top[1]); ux, uy = (low[0] - top[0]) / l, (low[1] - top[1]) / l; at = lambda k, side: (top[0] + ux * l * k - uy * w / 2 * side, top[1] + uy * l * k + ux * w / 2 * side)
    a, b = 0.09, until; step = (b - a) / turns
    for i in range(turns): p, q = at(a + step * i, 1), at(a + step * (i + 0.62), -1); out += path(d([p, q]), w=15, stroke=INK) + path(d([p, q]), w=9.5, stroke=spring) + path(d([lerp(p, q, 0.3), lerp(p, q, 0.62)]), w=2.8, stroke=shine)
    for k in (a - 0.03, b + 0.015): out += path(d([at(k, 1.12), at(k, -1.12)]), w=13, stroke=INK) + path(d([at(k, 1.08), at(k, -1.08)]), w=6.5, stroke='#8d8a8a')
    return out + eye(top, eyes) + eye(low, eyes)
def damper(top, low, w=34, fill='url(#blue)', until=0.58, eyes=13, bands=()):
    """A long tube with a rod in it; bands: where the bypass tubes and clamps sit."""
    out = rod(lerp(top, low, until - 0.05), low, w * 0.42) + rod(lerp(top, low, 0.03), lerp(top, low, until), w, fill)
    for k in (*bands, until): out += rod(lerp(top, low, k - 0.012), lerp(top, low, k + 0.012), w * 1.22, 'url(#silver)', 2.6)
    return out + eye(top, eyes) + eye(low, eyes)
def hub(x, y, r=57): return ''.join(disc(x, y, r * k, f, 3.6) for k, f in ((1, 'url(#steel)'), (0.81, 'url(#silver)'), (0.5, 'url(#steel)'))) + bolt(x, y, r * 0.25) + rect(x - r * 0.94, y - r * 0.37, r * 0.37, r * 0.75, 'url(#tail)', 4, 4)

def filter_(x, y, r=46):
    """Round air filter seen from its flat side."""
    return disc(x, y, r, 'url(#rubber)', 4.5) + ''.join(path(d([(x + math.cos(a) * r * 0.62, y + math.sin(a) * r * 0.62), (x + math.cos(a) * r * 0.9, y + math.sin(a) * r * 0.9)]), w=2.4, stroke='#6b6462') for a in [i * math.pi / 14 for i in range(28)]) + disc(x, y, r * 0.55, 'url(#silver)', 3.5) + bolt(x, y, 5)
def v8(x, y, s=1.0, cover='#c62f22'):
    """A V8 from its side, front to the right. x, y: middle of the block; about 250 x 190 at s = 1. Heads, four headers into one collector, belt drive."""
    g = rect(-118, -28, 226, 74, 'url(#steel)', 8) + path('M-100 46H78L58 84H-78Z', 'url(#rubber)') + ''.join(bolt(-88 + i * 32, 58, 3.4) for i in range(6))
    g += rect(-112, -66, 208, 40, 'url(#silver)', 6) + rect(-104, -98, 192, 34, cover, 9) + rect(-92, -91, 168, 6, '#ffffff', 3, 0).replace('fill="#ffffff"', 'fill="#ffffff" fill-opacity=".35"') + ''.join(bolt(-86 + i * 52, -72, 3.4) for i in range(4))
    for i in range(4): p = f'M{84 - i * 50} -44C{92 - i * 50} 6 {52 - i * 44} 22 {-20 - i * 26} 34'; g += path(p, w=19, stroke=INK) + path(p, w=13, stroke='#b8b2a6') + path(p, w=3.4, stroke='#fff7dd', more='transform="translate(-2 -3)"')
    g += rod((-160, 40), (-60, 34), 24)
    g += path('M112 -58L150 -34L150 26L112 48L104 20L104 -40Z', 'url(#rubber)', 4) + disc(126, 22, 24, 'url(#silver)') + disc(128, -38, 17, 'url(#silver)') + bolt(126, 22, 6) + bolt(128, -38, 5)
    return f'<g transform="translate({x} {y}) scale({s})">{g}</g>'
def tyre_flat(x, y, w, h, turn=0):
    """A spare lying flat: only its tread is seen."""
    g = rect(x, y, w, h, 'url(#rubber)', 12, 5) + ''.join(path(f'M{x + 12 + i * 30:g} {y + 8:g}l13 {h / 2 - 10:g} -13 {h / 2 - 8:g}', w=9, stroke='#5a514b') for i in range(int((w - 16) / 30))) + path(f'M{x + 10:g} {y + h / 2:g}H{x + w - 10:g}', w=4, stroke=INK)
    return f'<g transform="rotate({turn} {x + w / 2:g} {y + h / 2:g})">{g}</g>'

def driver_of(svg, x, y, s):
    """The designer's driver, put elsewhere. x, y: his neck."""
    i = svg.index('<path d="M-13 34Q-20 -3'); start = svg.rfind('<g transform="translate(', 0, svg.rfind('M-17 32L-24 1M-20 32H19', 0, i) - 0); start = svg.rfind('<g transform="translate(', 0, svg.index('M-17 32L-24 1M-20 32H19')); depth, k = 0, start
    for m in re.finditer(r'<g\b|</g>', svg[start:]):
        depth += 1 if m.group() == '<g' else -1
        if depth == 0: k = start + m.end(); break
    inner = svg[start:k]; inner = inner[inner.index('>') + 1:-4]
    return f'<g transform="translate({x} {y}) scale({s})">{inner}</g>'
def group(svg, name):
    start = svg.index(f'<g id="{name}"'); depth = 0
    for m in re.finditer(r'<g\b|</g>', svg[start:]):
        depth += 1 if m.group() == '<g' else -1
        if depth == 0: return svg[start:start + m.end()]
def layer(name, inner): return f'<g id="{name}" inkscape:groupmode="layer" inkscape:label="{name}">{inner}</g>'
def put(old, parts):
    """The designer's file with other drawings in some of its layers. Head, light and wheels stay."""
    head = old[:old.index('<g id="axle-rear"')]; body = layer('body', ''.join(layer(n, parts[n]) for n in ('frame', 'main-paint', 'trim')))
    return head + ''.join(layer(n, parts[n]) for n in ('axle-rear', 'shock-rear', 'axle-front', 'shock-front')) + body + group(old, 'wheel-rear') + group(old, 'wheel-front') + '</svg>\n'
