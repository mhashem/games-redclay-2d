"""Rock Spider, Sand Hopper, Big Rumble and Dust Chaser: engines that can be seen, tubes that meet, arms that reach. Draws everything but the
wheels and the driver, which are the designer's and stay as they are in the SVG files beside this one.
Usage: python3 tools/art/vehicles/draw.py [names], then python3 tools/art/painted.py. Mounts that move: also vehicles.json."""
import math, os, sys
from pencils import *
HERE = os.path.dirname(os.path.abspath(__file__))
def shaded(p, w=4.5): return path(p, 'url(#paint)', 0), path(p, 'url(#shade)', w)

def rock_spider(old):
    P = {}
    RH, FH = (256, 647), (1344, 647); rt, ft = (398, 330), (1276, 326)
    A, B = (530, 575), (1000, 575); D, E = (560, 148), (842, 152); F = (968, 337); W = (520, 345); G = (292, 318); H = (268, 430); I = (408, 452); M = ft; J = (1392, 338); K = (1448, 418); L = (1206, 470)
    P['axle-rear'] = tubes([[(256, 600), (560, 505)]], 15) + tubes([[(256, 672), (690, 578)]], 19) + eye((690, 578), 13) + hub(*RH)
    P['axle-front'] = tubes([[(1344, 600), (1040, 505)]], 15) + tubes([[(1344, 672), (905, 578)]], 19) + eye((905, 578), 13) + hub(*FH)
    P['shock-rear'] = coilover(rt, (292, 612), 50, 10); P['shock-front'] = coilover(ft, (1322, 612), 50, 10)
    f = ''
    # radiator with its fan behind the seat, along the rear stay
    f += '<g transform="translate(452 262) rotate(-37)">' + rect(-92, -8, 176, 46, 'url(#rubber)', 5) + ''.join(path(f'M{-80 + i * 13} -2V32', w=3, stroke='#77706c') for i in range(13)) + rect(-60, 38, 110, 14, 'url(#steel)', 4) + '</g>'
    f += v8(1094, 462, 1.0)
    f += driver_of(old, 712, 332, 3.35)
    far = [[D, (600, 345)], [E, (905, 345)]]
    f += tubes(far, 13, '#38363a', '#6f6b66')
    f += tubes([[A, B], [W, D, E, F], [W, A], [D, G, H, I, A], [G, W], [G, I], [W, I], [lerp(D, G, 0.5), W], [F, B], [F, M, J, K, L, B], [M, L], [F, L], [J, L]], 19)
    f += tubes([[(505, 345), F]], 19)
    f += rect(A[0] - 6, 578, B[0] - A[0] + 12, 26, 'url(#steel)', 5) + ''.join(bolt(A[0] + 20 + i * 92, 591) for i in range(6))
    f += rod((1090, 300), (1090, 372), 40, 'url(#steel)') + filter_(1090, 268, 44)
    f += tubes([[D, (549, 62)]], 6) + rect(628, 116, 176, 26, 'url(#steel)', 5) + ''.join(disc(650 + i * 33, 129, 8, CREAM, 2) for i in range(5))
    f += rect(1372, 368, 62, 44, 'url(#rubber)', 6) + ''.join(path(f'M{1384 + i * 9} 374V406', w=3.4, stroke='#b8b2a6') for i in range(5)) + rect(1378, 300, 44, 32, CREAM, 7)  # winch and lamp
    P['frame'] = f + rect(266, 372, 26, 38, 'url(#tail)', 8) + rect(1436, 420, 28, 38, 'url(#tail)', 8)
    tub = 'M500 352L598 356Q640 362 668 398Q684 418 712 418H852Q884 418 902 396L948 346L972 340L986 420L996 506L984 560H540Z'
    hood = 'M952 340L1012 298Q1170 284 1304 298L1398 334L1384 356L1220 350L1030 354L974 362Z'
    a, b = shaded(tub); c, e = shaded(hood); P['main-paint'] = a + c
    t = b + e + path('M520 494H995L984 560H540Z', 'url(#steel)', 3) + ''.join(bolt(566 + i * 74, 528) for i in range(6))
    t += path('M610 362L624 556M922 372L940 556', w=2.8) + path('M668 432H880L922 392L896 444H674Z', CREAM, 0) + path('M1026 312Q1170 298 1290 309L1344 326L1060 322Z', CREAM, 0, more='fill-opacity=".55"')
    P['trim'] = t + text('RED CLAY', 772, 484, 38) + text('07', 1262, 345, 27)
    return P

def sand_hopper(old):
    P = {}
    RH, FH = (482, 660), (1538, 680); rt, ft = (618, 352), (1424, 428)
    A, B = (690, 640), (1300, 640); D, E = (842, 196), (1128, 226); F = (1290, 432); W = (712, 446); G = (590, 318); H = (196, 356); I = (176, 588); Q = (330, 628); M = (1424, 428); N = (1694, 536); O = (1712, 592)
    P['axle-rear'] = tubes([[RH, (770, 622)]], 26) + tubes([[(482, 640), (690, 600)]], 14) + eye((770, 622), 14) + hub(*RH, 52)
    P['axle-front'] = tubes([[(1538, 700), (1302, 634)]], 17) + tubes([[(1538, 652), (1316, 590)]], 14) + eye((1302, 634), 12) + hub(*FH, 50)
    P['shock-rear'] = damper((566, 352), (470, 632), 26, 'url(#steel)', 0.55, 11) + coilover(rt, (512, 636), 52, 10); P['shock-front'] = coilover(ft, (1512, 652), 44, 8)
    f = tubes([[G, (478, 40)]], 6)
    # air-cooled flat four behind the axle: finned barrels, fan in its shroud, belt, two carburettors, a stinger that sweeps up
    en = path('M214 610L232 566H402L416 610Z', 'url(#rubber)') + rect(222, 500, 186, 72, 'url(#silver)', 8) + ''.join(path(f'M228 {512 + i * 12}H402', w=3.4) for i in range(5)) + rect(250, 486, 132, 20, 'url(#steel)', 4)
    en += path('M246 490V424Q246 372 316 372Q386 372 386 424V490Z', 'url(#rubber)', 5) + disc(316, 432, 46, 'url(#silver)') + disc(316, 432, 36, '#2a272a', 3) + ''.join(path(f'M316 432L{316 + 34 * math.cos(a):.1f} {432 + 34 * math.sin(a):.1f}', w=5, stroke='#a6a19a') for a in [i * math.pi / 5 for i in range(10)]) + disc(316, 432, 11, '#e08a2a', 3)
    en += path('M296 470L304 560M336 470L330 560', w=5) + disc(317, 566, 24, 'url(#steel)') + bolt(317, 566, 6)
    for x in (212, 420): en += rect(x - 9, 446, 18, 60, 'url(#silver)', 3) + rect(x - 22, 424, 44, 26, 'url(#steel)', 5) + rect(x - 30, 394, 60, 30, '#c62f22', 7) + path(f'M{x - 20} 402V416M{x - 8} 402V416M{x + 4} 402V416M{x + 16} 402V416', w=2.6, stroke='#ffb79f')
    ex = 'M404 596C340 640 260 652 208 606C160 562 150 470 132 356'; en += path(ex, w=33, stroke=INK) + path(ex, w=25, stroke='#a6a19a') + path(ex, w=6, stroke='#fff7dd', more='transform="translate(-4 -4)"') + rod((136, 384), (122, 268), 40, 'url(#silver)')
    f += en
    f += rect(744, 330, 92, 66, 'url(#silver)', 16) + path('M766 332V394M814 332V394', w=3) + disc(790, 326, 9, '#c62f22', 3)  # tank
    f += driver_of(old, 962, 392, 3.3)
    f += tubes([[D, (900, 446)], [E, (1236, 446)]], 12, '#38363a', '#6f6b66')
    f += tubes([[A, B], [W, D, E, F], [W, A], [D, G, H, I, Q, A], [G, W], [G, A], [W, F], [lerp(G, H, 0.52), Q], [lerp(D, G, 0.5), W], [F, M, N, O, B], [F, B], [M, B], [M, lerp(O, B, 0.36)], [N, lerp(O, B, 0.36)]], 18)
    f += rect(680, 634, 630, 20, 'url(#steel)', 5) + ''.join(bolt(706 + i * 97, 644, 3.6) for i in range(7))
    P['frame'] = f + rect(170, 448, 28, 48, 'url(#tail)', 6) + rect(1650, 486, 40, 32, CREAM, 7) + rect(1700, 580, 26, 34, 'url(#tail)', 7) + path('M478 40L436 98L330 112L352 76L302 58L420 32Z', 'url(#paint)', 4)
    tub = 'M700 458H1092Q1130 458 1160 434Q1196 410 1250 410L1296 432L1404 462L1386 548L1300 632H700Z'
    a, b = shaded(tub); P['main-paint'] = a
    t = b + path('M700 524L990 520L1090 556L1236 632H700Z', 'url(#steel)', 0) + path('M700 508L996 504L1100 542L1262 632H1226L1086 562L988 526L700 530Z', CREAM, 0) + path(tub, 'none') + path('M1294 434V632', w=2.8) + ''.join(bolt(*p, 4) for p in ((724, 478), (724, 612), (1270, 612), (1376, 476)))
    P['trim'] = t + text('SAND HOPPER', 1130, 498, 32) + text('88', 806, 602, 58)
    return P

def big_rumble(old):
    P = {}; R1, R2 = '#a8231f', '#ef8a74'
    RH, FH = (468, 1078), (1892, 1078)
    def end(s):  # s = 1 for the rear, -1 for the front: the truck's own mirror
        X = lambda x: 1180 + (x - 1180) * s; h = (X(468), 1078)
        ax = tubes([[(X(468), 1014), (X(1010), 876)]], 24, '#8d8a8a', '#e6e2da') + tubes([[(X(468), 1122), (X(1000), 996)]], 32, R1, R2) + eye((X(1000), 996), 17) + eye((X(1010), 876), 14) + hub(*h, 92)
        sh = damper((X(690), 612), (X(520), 1052), 50, 'url(#blue)', 0.60, 18, (0.2,)) + damper((X(622), 606), (X(440), 1046), 44, 'url(#silver)', 0.60, 17, (0.2,)); return ax, sh
    P['axle-rear'], P['shock-rear'] = end(1); P['axle-front'], P['shock-front'] = end(-1)
    # chassis: a cage of tubes between the four-links; its towers carry the dampers, its upper rail the body
    X = lambda x: 2360 - x; low, mid = 996, 868
    half = [[(1000, low), (1180, low)], [(880, mid), (1180, mid)], [(1000, low), (880, mid), (656, 590), (600, 590)], [(656, 590), (880, 700), (1180, 700)], [(1000, low), (1000, mid)], [(1000, mid), (1180, low)], [(880, mid), (880, 700)]]
    f = rect(1040, 872, 290, 104, 'url(#rubber)', 12, 5) + rect(1070, 890, 120, 66, 'url(#silver)', 8) + ''.join(path(f'M{1084 + i * 18} 896V950', w=3) for i in range(6)) + disc(1262, 926, 40, 'url(#silver)') + disc(1262, 926, 18, 'url(#steel)') + rod((1190, 926), (1226, 926), 26)  # gearbox and drop box
    f += tubes([d(l) for l in half] + [d([(X(a), b) for a, b in l]) for l in half], 26, R1, R2) + ''.join(eye(p, 17) for p in ((1000, low), (X(1000), low)))
    # the engine sits behind the cab: blown V8, its pipes come up through the bed
    e = rect(596, 366, 260, 120, 'url(#steel)', 8) + rect(610, 330, 232, 44, 'url(#silver)', 7) + rect(620, 256, 214, 78, 'url(#silver)', 8) + ''.join(path(f'M{640 + i * 20} 264V326', w=4) for i in range(10)) + rect(836, 262, 26, 170, 'url(#rubber)', 8) + disc(849, 290, 24, 'url(#silver)') + bolt(849, 290, 6)
    e += rect(640, 226, 174, 30, 'url(#steel)', 5) + path('M636 226L650 164Q654 150 670 150H812Q834 150 834 170V226Z', '#c62f22', 5) + ''.join(disc(684 + i * 48, 192, 17, '#1b181b', 3) for i in range(3)) + path('M662 162H816', w=5, stroke='#ffb79f')
    for i in range(4): p = f'M{640 + i * 50} 446C{630 + i * 46} 380 {600 + i * 40} 372 {552 + i * 36} 318'; e += path(p, w=27, stroke=INK) + path(p, w=20, stroke='#b8b2a6') + path(p, w=5, stroke='#fff7dd', more='transform="translate(-3 -3)"')
    e = f'<g transform="translate(0 52)">{e}</g>'
    f += e + tubes([[(470, 470), (900, 250)], [(900, 470), (900, 240)]], 22, R1, R2) + rect(872, 196, 54, 60, 'url(#rubber)', 8)
    f += tubes([[(104, 560), (64, 560), (64, 650), (112, 656)], [(2246, 560), (2292, 574), (2292, 650), (2240, 660)]], 18)
    P['frame'] = f + rect(96, 652, 40, 46, 'url(#tail)', 9) + rect(2216, 656, 40, 46, 'url(#tail)', 9) + path('M1716 446Q1740 400 1810 398H1880Q1950 402 1964 448Z', 'url(#rubber)', 5)
    out = 'M112 470Q112 452 132 452H902L956 250Q966 214 1004 214H1290Q1348 214 1392 246L1612 424Q1800 420 2010 432Q2160 440 2214 468Q2252 492 2252 560L2240 690L2168 706Q2140 548 1892 548Q1660 548 1618 760L1586 846H774L742 760Q700 548 468 548Q236 548 196 706L126 690Z'
    a, b = shaded(out, 5); P['main-paint'] = a
    dark = 'M114 560H232Q320 520 468 520Q640 520 722 600L860 760H1500L1638 600Q1720 520 1892 520Q2050 520 2140 566L2251 590L2240 690L2168 706Q2140 548 1892 548Q1660 548 1618 760L1586 846H774L742 760Q700 548 468 548Q236 548 196 706L126 690Z'
    line = 'M114 546H232Q320 500 468 500Q654 500 736 588L870 742H1490L1624 588Q1706 500 1892 500Q2050 500 2140 548L2252 574V602L2138 576Q2050 528 1892 528Q1722 528 1644 610L1504 768H856L716 610Q638 528 468 528Q320 528 236 572H114Z'
    t = b + path(dark, 'url(#steel)', 0) + path(line, '#f6b32a', 0) + path(out, 'none', 5) + rect(740, 838, 880, 30, 'url(#steel)', 12) + ''.join(bolt(790 + i * 130, 853) for i in range(7))
    t += path('M962 424L1004 268Q1010 250 1030 250H1178V424Z', 'url(#glass)', 5) + path('M1204 424V250H1284Q1330 250 1364 276L1546 424Z', 'url(#glass)', 5)
    t += ''.join(path(p, '#9fc4c6', 0, more='fill-opacity=".75"') for p in ('M1050 418L1120 262H1152L1082 418Z', 'M1100 418L1168 266V300L1116 418Z', 'M1270 418L1330 268L1352 282L1300 418Z', 'M1326 418L1372 300L1386 312L1346 418Z'))
    t += path('M940 440L930 640L1000 742M1190 440V742M1580 440L1560 640L1500 730', w=3) + rect(1216, 462, 74, 16, 'url(#steel)', 6, 4) + path('M1000 452H1560', w=4, stroke='#ffc9b8') + path('M150 462H880', w=4, stroke='#ffc9b8')
    t += rect(112, 476, 50, 84, 'url(#tail)', 6) + path('M2112 470Q2190 474 2232 500L2240 548L2130 528Z', 'url(#silver)', 5)
    P['trim'] = t + text('BIG RUMBLE', 1190, 640, 82) + text('RED CLAY', 1190, 812, 32, '#f6b32a')
    return P

def dust_chaser(old):
    P = {}
    RH, FH = (526, 775), (1786, 775)
    P['axle-rear'] = tubes([[(526, 800), (1030, 742)]], 30) + tubes([[(526, 716), (900, 640)]], 17) + eye((1030, 742), 16) + hub(*RH, 78)
    P['axle-front'] = tubes([[(1786, 806), (1430, 742)]], 26) + tubes([[(1786, 704), (1500, 640)]], 18) + eye((1430, 742), 14) + hub(*FH, 76)
    P['shock-rear'] = damper((600, 404), (520, 752), 46, 'url(#blue)', 0.56, 15, (0.16, 0.34)) + coilover((690, 408), (588, 756), 56, 11, eyes=15); P['shock-front'] = damper((1752, 440), (1812, 752), 40, 'url(#blue)', 0.56, 14, (0.16, 0.34)) + coilover((1676, 440), (1748, 756), 52, 9, eyes=14)
    S = (690, 372); T = (884, 188)
    f = tyre_flat(256, 330, 380, 60, -2) + tyre_flat(270, 268, 380, 60, -2)
    f += tubes([[(884, 440), T, S, (330, 404), (150, 420)], [S, (884, 440)], [lerp(T, S, 0.5), (884, 330)], [S, (560, 640), (820, 742)], [S, (820, 742)], [(330, 404), (560, 640)], [(150, 420), (130, 560), (560, 640)]], 20)
    f += tubes([[(1500, 742), (1660, 404), (1980, 470), (2070, 640), (1660, 640)], [(1660, 404), (1660, 640)], [(1980, 470), (1660, 640)]], 18)
    f += tubes([[(980, 168), (966, 40)]], 6) + rect(862, 150, 150, 24, 'url(#steel)', 5) + ''.join(disc(882 + i * 28, 162, 7.5, CREAM, 2) for i in range(5))
    f += path('M1040 160L1180 118H1230L1218 166Z', 'url(#steel)', 5)
    f += tubes([[(136, 520), (76, 530), (76, 618), (150, 628)], [(2120, 560), (2176, 580), (2170, 664), (2090, 690)]], 17) + rect(880, 738, 640, 26, 'url(#steel)', 6) + ''.join(bolt(910 + i * 97, 751) for i in range(7))
    P['frame'] = f + rect(2150, 536, 46, 38, CREAM, 8) + rect(136, 610, 34, 40, 'url(#tail)', 8)
    out = 'M92 424Q92 404 112 404L800 398L872 384L904 204Q910 172 944 170H1204Q1256 170 1294 196L1500 356Q1760 344 1960 372Q2084 390 2120 430L2142 560L2116 690L2042 700Q2030 480 1786 480Q1560 480 1530 742H846Q790 456 526 456Q318 456 268 640L170 610L112 560Z'
    a, b = shaded(out, 5); P['main-paint'] = a
    red = 'M92 424Q92 404 112 404L742 399L900 742H846Q790 456 526 456Q318 456 268 640L170 610L112 560Z'
    t = b + path(red, 'url(#tail)', 0) + path('M742 399H806L964 742H900Z', CREAM, 0) + path(out, 'none', 5)
    t += path('M926 366L952 222Q956 206 974 206H1200Q1240 206 1270 230L1444 366Z', 'url(#glass)', 5) + '<clipPath id="net"><path d="M926 366L952 222Q956 206 974 206H1180V366Z"/></clipPath><g clip-path="url(#net)">' + path(''.join(f'M{930 + i * 24} 200V370' for i in range(11)) + ''.join(f'M920 {224 + i * 26}H1190' for i in range(6)), w=3.4, stroke='#b9b2a7') + '</g>' + path('M1180 206V366', w=6) + path('M1250 358L1290 258L1318 280L1286 358Z', '#9fc4c6', 0, more='fill-opacity=".7"')
    t += path('M906 392V742M1486 372L1470 600L1500 742', w=3) + rect(930, 396, 66, 15, 'url(#steel)', 6, 4) + path('M1500 372Q1750 362 1950 390Q2040 402 2090 428', w=5, stroke=CREAM, more='stroke-opacity=".7"')
    t += rect(98, 430, 34, 92, 'url(#tail)', 6) + path('M2020 432Q2084 438 2118 462L2130 526L2044 502Z', 'url(#silver)', 5) + path('M2050 612L2134 598L2116 690L2052 698Z', 'url(#rubber)', 4)
    t += text('DUST CHASER', 1210, 502, 58) + rect(1120, 536, 178, 132, CREAM, 6, 4) + text('47', 1209, 638, 104, INK)
    P['trim'] = t + text('RED CLAY', 420, 440, 26)
    return P

DRAWN = {'rockspider': rock_spider, 'sandhopper': sand_hopper, 'bigrumble': big_rumble, 'dustchaser': dust_chaser}
if __name__ == '__main__':
    for id in sys.argv[1:] or DRAWN:
        name = f'{HERE}/{id}.svg'; old = open(name).read(); open(name, 'w').write(put(old, DRAWN[id](old)))
