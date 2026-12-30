# Where the numbers come from

**Published** (makers, builders, road tests): power, torque peaks, gear ratios, wheelbase, track, weight, tyre sizes, low-range ratio, lockers.
**Published formula:** tyre stiffness from size and pressure (Rhyne, 2005).
**Measured with the 3D game's physics:** the targets for road tests, physics checks and course times.
**Estimated:** damping, balance heights, resistance to turning, axle limits, grip on clay, mud and rock, how far tyres sink, shape of the torque curve between published points.

Truck numbers live in `src/data/trucks.json` and `src/data/own-trucks.json`; `docs/TRUCK-FIELDS.md` explains each field.

**Axle housings** (`src/data/housings.json`): estimated, taken from the 3D game's `web/vehicles.js`.
**Belly contact:** 400,000 N/m, 12,000 Ns/m and friction 0.3 from the specification; friction 0.2 in mud tuned here.
**Flat ground of the game** (`ALONG` in `src/sim/ground.ts`, steepness limits, stone heights): our own estimates, tuned until `tests/player.ts` finished every course in all four trucks without the winch and rushing still cost axle health.
**Mud** (how much sticks, dries and washes off): our own estimates, for the picture only.

## Clash Monster (`src/data/own-trucks.json`)
Measured after the four-door Wrangler Rubicon with the 2.0 turbo and the automatic, once with its hard top on the standard 33-inch tyres, once without roof on the factory 35-inch package. `tests/clash.test.ts` holds the data, the standing truck and the picture to the published numbers.

**Published by the maker** ([data sheet 2026](https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/specs/2026_JP_Wrangler_SPl4u58u77eeicb0t51n2lc8s5fg.pdf)):
| | Hard top | Caged |
| --- | --- | --- |
| Wheelbase | 3,008 mm | 3,008 mm |
| Length with the spare, width | 4,785 and 1,877 mm | 4,890 and 2,014 mm |
| Height | 1,868 mm | 1,918 mm with the hard top; without it the cage ends 2 to 3 cm lower (estimated) |
| Overhang front, rear | 742, 1,036 mm | 742, 1,140 mm (from the length) |
| Track | 1,636 mm | 1,699 mm |
| Ground clearance | 274 mm | 328 mm |
| Approach, breakover, departure | 43.9, 22.6, 37 degrees | 47.4, 26.7, 40.4 degrees |
| Tyre | LT285/70R17 | LT315/70R17 |
| Axle ratio, crawl ratio | 4.10, 77.2 to 1 | 4.56, 85.9 to 1 |

Both: 270 hp at 5,250 rpm, 400 Nm at 3,000 rpm; gears 4.71, 3.13, 2.10, 1.67, 1.28, 1.00, 0.84, 0.67, reverse 3.30; low range 4.0 to 1; 2H, 4H, 4L; lockers rear and front; sway bar that disconnects; hill descent; 2,105 kg, 53% in front, to which a driver of 75 kg is added.

**Published by others:** tyre diameter 32.8 and 34.4 in, weight 50 and 62 lb ([285](https://tiresize.com/tires/BFGoodrich/All-Terrain-TA-KO2-285-70R17.htm), [315](https://www.tiresize.com/tires/BFGoodrich/All-Terrain-TA-KO2-315-70R17.htm)); 0 to 60 mph in 8.0 s and the quarter mile in 16.2 s at 83.2 mph ([list of road tests](https://www.0-60specs.com/jeep/wrangler-0-60-times)). Ours: 7.8 s, 16.2 s at 86 mph.
**Measured by a spring maker:** springs 123 to 128 lb/in in front and 172 to 176 at the rear, with the 2-inch lift 131 to 133 and 180 to 182 ([forum post](https://www.jlwranglerforums.com/forum/threads/spring-rates.16491/post-1005446)).
**Estimated:** damping, travel, height of the balance point, resistance to turning, weight of the axles and of the caged version, air drag, what axles can take, grip and pressures of the tyres, brakes (176 ft from 70 mph), torque between the two published points, torque held back at the start (`launch`, set so that the road test fits), engine inertia.
**Not as in the real one:** 4L engages below 8.6 km/h as in the other trucks; the real one asks for 3 to 5 km/h. The full-time 4WD Auto mode is left out, because the lever has 2H, 4H and 4L.
