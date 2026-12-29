# Where the pictures and letters come from

| In the game | Source |
| --- | --- |
| Trucks: bodies in four paints, wheels, axles | Our own 3D models from `games-redclay`, photographed from 8 degrees above the right side by `tools/art/trucks.mjs` and developed by `tools/art/develop.py` |
| Trucks lying over, 21 angles in four paints | The same models, by `tools/art/rolls.mjs` and `tools/art/rolls.py` |
| Desert, frozen pass and canyon: mountains, dunes, mesas, skies, sand, snow, rock, boulders, spruces, cacti | Worked out from noise in `tools/art/lands.py`; bushes and grass from the CC0 plant scans of the jungle |
| Clay, mud, gravel, moss, leaf litter, bark, sky | CC0 scans from [Poly Haven](https://polyhaven.com), as prepared for `games-redclay` (its `docs/ASSETS.md` names each scan) |
| Jungle layers and roadside plants | Built by `tools/art/jungle.py` from CC0 plant scans of the same source |
| Loose rocks, branches, dust, water, gauges, all sound | Drawn or made in code |
| Letters | Saira Condensed and Saira Stencil One, SIL Open Font License 1.1, served from the game itself |

To rebuild: clone `games-redclay` next to this folder, run `npm ci` in it, then
`node tools/art/trucks.mjs ../games-redclay /tmp/raw`, `python3 tools/art/develop.py /tmp/raw public/art` `npm run art`,
`node tools/art/rolls.mjs ../games-redclay /tmp/rolls` and `python3 tools/art/lands.py ../games-redclay/web/img public/art`.
