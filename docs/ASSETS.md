# Where the pictures and letters come from

| In the game | Source |
| --- | --- |
| Seven vehicles: crawler, rally car, buggy, farm buggy, monster truck, Baja truck, forward-cab truck (`tools/art/vehicles/`) | Drawn for this game to the owner's order and supplied by him on 1 January 2027; Rock Spider, Sand Hopper, Big Rumble and Dust Chaser were then redrawn here, on his wheels and measures |
| The six first trucks (`tools/art/fleet/`) and the four lands: skies, ridges, trees, earth, road, plants, stones (`tools/art/lands/`) | Drawn for this game to the owner's order, supplied by him on 1 January 2027 |
| Mud, deep sand and snow, rock, ice and boards of the road; loose stones, twigs, sawn trunks | Drawn by `tools/art/drawn.py` with the strokes and colours of those drawings |
| Bent axle housing and torn half shaft of a snapped axle (`tools/art/broken/`) | Drawn for this game |
| Dust, flying mud, water, signs, gauges, all sound | Drawn or made in code |
| Logo and icon of the game (`tools/icon/logo.png`, `square.png`, Android's one-colour icon; from them `public/icon-*.png`, `store/`, `android/app/src/main/res/mipmap-*`) | Supplied by the owner on 31 December 2026 and 1 January 2027, used unchanged; sized by `tools/icon/sizes.py` |
| Letters | Saira Condensed and Saira Stencil One, SIL Open Font License 1.1, served from the game itself |

No maker's name, badge or body copy is in any of them.

To rebuild (needs `rsvg-convert`, Pillow, numpy and the font DejaVu Sans Bold): `npm run art`. A changed drawing needs nothing else.
