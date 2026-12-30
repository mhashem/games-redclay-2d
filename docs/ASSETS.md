# Where the pictures and letters come from

| In the game | Source |
| --- | --- |
| Trucks: bodies in four paints, wheels, axles | Our own 3D models from `games-redclay`, photographed exactly from the right side in three layers (sky light, sun light, direction) by `tools/art/trucks.mjs` and developed by `tools/art/develop.py` |
| Desert, frozen pass and canyon: mountains, dunes, mesas, skies, sand, snow, rock, boulders | Worked out from noise in `tools/art/lands.py`; spruces, bushes and grass put together from the CC0 plant scans of the jungle |
| Clay, mud, gravel, moss, leaf litter, bark, sky | CC0 scans from [Poly Haven](https://polyhaven.com), as prepared for `games-redclay` (its `docs/ASSETS.md` names each scan) |
| Jungle layers and roadside plants | Built by `tools/art/jungle.py` from CC0 plant scans of the same source |
| Loose rocks, branches, sawn trunks, dust, mud, light shafts, water, gauges, all sound | Drawn or made in code |
| Icon of the game (`public/icon-*.png`, `store/`) | Our own 3D model of a tube-frame rock crawler, built in code and photographed by `tools/icon/crawler.py` (Blender), sized by `tools/icon/sizes.py`. Our own colours and lettering: no real car, sponsor or start number |
| Letters | Saira Condensed and Saira Stencil One, SIL Open Font License 1.1, served from the game itself |

To rebuild: clone `games-redclay` next to this folder, run `npm ci` in it, then
`node tools/art/trucks.mjs ../games-redclay /tmp/raw`, `python3 tools/art/develop.py /tmp/raw public/art`, `npm run art` and `python3 tools/art/lands.py ../games-redclay/web/img public/art`.
