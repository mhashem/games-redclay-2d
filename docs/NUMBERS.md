# Where the numbers come from

**Published** (makers, builders, road tests): power, torque peaks, gear ratios, wheelbase, track, weight, tyre sizes, low-range ratio, lockers.
**Published formula:** tyre stiffness from size and pressure (Rhyne, 2005).
**Measured with the 3D game's physics:** the targets for road tests, physics checks and course times.
**Estimated:** damping, balance heights, resistance to turning, axle limits, grip on dry clay and rock, shape of the torque curve between published points.

Truck numbers live in `src/data/trucks.json` and `src/data/own-trucks.json`; `docs/TRUCK-FIELDS.md` explains each field.

**Axle housings** (`src/data/housings.json`): estimated, taken from the 3D game's `web/vehicles.js`.
**Belly contact:** 400,000 N/m, 12,000 Ns/m and friction 0.3 from the specification; friction 0.2 in mud tuned here. **Roof on the ground,** from 25 cm above the balance point up: friction 0.8, estimated, so that a slide from 70 km/h ends after 24 m (63 m before).
**What counts as a rollover** (`ROLLED`, `ON_ITS_BACK` in `core/src/truck.rs`; `STOOD`, `RECOVERED` in `src/sim/game.ts`): 0.3 s on the roof, within 60 degrees of flat on its back; the truck stood well after 0.1 s on all wheels, and the accident is over after 1 s the right way up. All four are our own estimates. The 0.1 s was set by trying: with 0.5 s a truck at full gas went back by up to 1.4 km.
**A hard blow in the race** (`src/data/rules.json`): the tyres carry more than 5 times the weight of the truck. It costs 10 s, and what follows within 0.5 s belongs to it. With air let out the limit is 1 + 4 times the root of the pressure against road pressure, but never under 4: the peak of a fall on a spring grows with the root of its stiffness. All four are our own estimates, set by trying: at road pressure and full gas a run has 1 to 11 of them, a careful player has none in 9 vehicles, 1 or 2 in 3, and 5 in Ranch Hand.
**Medals of the race** (`src/data/rules.json`): ours, set by measuring. `tests/racer.ts` is a quick driver who lifts before jumps. Gold is the best of his twenty races plus 5%, silver plus 15%. Bronze is the time of the careful player (`tests/player.ts`) plus 10%. Gold and silver therefore hang not only on the physics but also on how this driver is tuned: his numbers, named at the top of `tests/racer.ts`, are guesses. Braking from 0.2 instead of 0.5 m/s too fast, for one, takes gold in Gravel Fox from 110 to 95 s. The limits win over `medals2D` in `trucks.json`, which was a suggestion of the specification. `tests/finish-medals.test.ts` measures them anew each time, prints the table, and fails when a limit no longer fits the physics.
**Flat ground of the game** (`ALONG` in `src/sim/ground.ts`, steepness limits, stone heights): our own estimates, tuned until `tests/player.ts` finished every course in all four trucks without the winch and rushing still cost axle health.
**Water** (drag in full from 30 cm deep, `WADE` in `core/src/truck.rs`): our own estimate, set so that the fords take as long as with the 15 cm we used before, where all the drag started. The specification names no depth.
**Mud and snow on the truck** (how much sticks, dries, falls and washes off): our own estimates, for the picture only.

## Soft ground (numbers in `src/sim/soil.ts`, formulas in `core/src/soil.rs`)
**Published formulas:** Bekker (pressure and depth, sinkage of a wheel, drag of the rut), Mohr-Coulomb and Janosi-Hanamoto (push after a way of shearing), Lyasko 2010 (a slipping tyre sinks deeper). A soft tyre counts as a larger round one (Schmid): both have the same length on the ground. Its own flattening follows from a patch of load divided by pressure, with 4 psi for the side walls (estimated).

| Soil | n | kc | kphi | c, kPa | phi | K, m | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dry sand | 1.1 | 0.9 | 1523.4 | 1.0 | 30 | 0.025 | [Shibly, Iagnemma and Dubowsky 2005, table 1](https://fada.birzeit.edu/bitstream/20.500.11889/7935/1/An%20equivalent%20soil%20mechanics%20formulation%20for%20rigid%20wheels%20in%20deformable%20terrain%2c%20with%20application%20to%20planetary%20exploration%20rovers.pdf) |
| Fresh snow | 1.6 | 4.4 | 196.7 | 1.0 | 19.7 | 0.04 | the same |
| Wet clay (puddles, banks of the fords): lean clay, 32% water | 0.15 | 1.5 | 120 | 13.8 | 11 | 0.01 | [NATO STO, historic Bekker table](https://publications.sto.nato.int/publications/STO%20Technical%20Reports/STO-TM-AVT-308/TM-AVT-308-ANN-L.pdf); K from the clayey soil of the first source |
| Bog: heavy clay, 40% water | 0.11 | 1.84 | 103 | 20.7 | 6 | 0.01 | the same |

**Measured by others:** packed snow 0.35 braking and 0.20 pulling, ice 0.09 and about 0.08 ([Navin and others, SAE 960652](https://saemobilus.sae.org/content/960652)). Here the grip falls from the first value to the second as the tyre spins; on ice to 0.07.
**Estimated:** how thick the soft layers are (bog 28 cm, sand 35, dune 16, drift 22, puddles 10), grip of the firm ground below them, how fast a spinning tyre digs (30 cm a second at most), 30 degrees for the walls of a hole, 0.5 for a bare stone in the snow.
**Left out:** the soil a tyre pushes ahead of itself and the push of the blocks at its sides. `tyre.tread` stands for the difference between treads.

## Clash Monster (`src/data/own-trucks.json`)
Both are measured after the four-door Wrangler Rubicon with the 2.0 turbo and the automatic. **Hard top:** the factory's own version on 35-inch tyres. **Caged:** the same car as people build it for rocks: no roof, roll cage, strong axles, coil-overs on long arms, 40-inch mud tyres. `tests/clash.test.ts` holds data, standing truck and picture to the published numbers.

**Published by the maker** ([data sheet 2026](https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/specs/2026_JP_Wrangler_SPl4u58u77eeicb0t51n2lc8s5fg.pdf)), hard top: wheelbase 3,008 mm, length with the spare 4,890, width 2,014, height 1,918, front overhang 742, track 1,699, ground clearance 328 mm; approach, breakover and departure 47.4, 26.7 and 40.4 degrees; tyre LT315/70R17; axles 4.56. For both: 270 hp at 5,250 rpm, 400 Nm at 3,000 rpm; gears 4.71, 3.13, 2.10, 1.67, 1.28, 1.00, 0.84, 0.67, reverse 3.30; low range 4.0 to 1; 2H, 4H, 4L; lockers rear and front; a sway bar that disconnects. The standard truck on 33-inch tyres weighs 2,105 kg, 53% of it in front; at most it may weigh 2,710 kg ([5,975 lb](https://www.cars.com/research/jeep-wrangler-2024/specs/435416)).
**Calculated from these:** crawl ratio 4.71 x 4.0 x 4.56 = 85.9 to 1, caged with 5.13 axles 96.6 to 1.

**Published by others**
- Tyres: 315/70R17 34.4 in and 62 lb, "35-inch" by class ([list](https://www.tiresize.com/tires/BFGoodrich/All-Terrain-TA-KO2-315-70R17.htm)); 40x13.50R17 39.5 in and 90 lb ([list](https://tiresize.com/tires/BFGoodrich/Mud-Terrain-TA-KM3-40X13.50R17.htm)).
- Caged, the pattern: 60-class axles, 40-inch tyres on 17-inch beadlocks, 2.5-inch dampers with reservoirs, three arms and a track bar ([a well-known build](https://www.jk-forum.com/articles/monster-machines-genright-terremoto/)). Travel 11.5 to 12 in with 3 to 4.5 in of lift ([coil-over kit](https://www.quadratec.com/p/evo-manufacturing/enforcer-pro-nv2514-coil-over-lift-kits-jeep-wrangler-jl)): ours has 30 cm and 10 cm. Axle ratio 5.13, "5.13 or 5.38" for 40s ([owners](https://www.jeepgladiatorforum.com/forum/threads/dana-60s-for-40-inch-tires-questions.26143/latest)).
- Pressures of 10 to 15 psi on rock, 6 to 8 with beadlocks ([guide](https://metalcloak.com/blog/airing-down-101)).
- Road test of the standard truck: 60 mph in 8.0 s, quarter mile in 16.2 s at 83.2 mph ([list of road tests](https://www.0-60specs.com/jeep/wrangler-0-60-times)). Ours, put back on standard wheels and axles: 7.8 s, 16.2 s at 86 mph.

**Measured by a spring maker**, hard top: 131 to 133 lb/in in front, 180 to 182 at the rear, for the springs with a lift ([forum post](https://www.jlwranglerforums.com/forum/threads/spring-rates.16491/post-1005446)).

**Worked out:** what the half-shafts of the hard top take, 6,300 Nm in front and 7,200 at the rear. They have 32 splines and are 1.366 in thick at both ends ([owners quoting the axle maker](https://www.jlwranglerforums.com/forum/threads/jl-rubicon-axle-specs.3649/post-252804)). Strength goes with the third power of the thickness; a 35-spline shaft of 1.50 in failed at 11,250 Nm on the test bench that sets the scale for Mesa (`docs/VEHICLES.md` of the 3D game), so this one fails near 8,500. Mesa's front and rear axles start to wear at 74% and 85% of what their 40-spline shafts take (thickness taken as 1.62 in, our assumption); the same shares are used here.
**Estimated:** weight of both versions (standard truck, plus tyres, lift, axles, cage, bumpers, less roof and half doors, plus a driver of 75 kg: 2,220 and 2,470 kg, 52% in front with the driver); travel of the hard top (23 cm in front, 24.5 at the rear); axle housings (radius 126 mm, caged 147 mm as for other axles of that class, which leaves 29 and 33 cm under them; the skid plate stands 33 and 48 cm high); rates of the coil-overs (28,000 and 26,000 N/m); damping; height of the balance point (0.77 and 0.84 m); resistance to turning; weight and strength of the axles; track, width, length and height of the caged one (its cage ends at 1.99 m); air drag; brakes; torque between the two published points and at the start (`launch`, set so that the road test fits); engine inertia; grip on asphalt.
**Tread** (`tyre.tread`), estimated: against an ordinary tyre the all-terrain tread has 97% of the grip in mud and 105% on packed snow; the mud tread 112% in mud, 106% on rock, 93% on snow, 85% on ice. The direction follows tyre tests, the size is ours.
**Not as in the real one:** 4L engages below 8.6 km/h as in the other trucks; the real one asks for 3 to 5 km/h. The full-time 4WD Auto mode is left out, because the lever has 2H, 4H and 4L.

## The seven vehicles (`src/data/own-trucks.json`)
None copies one real machine. Wheelbase, tyre size, body and where springs stand come from the drawings; mechanics from what is published for the kind. `tests/seven.test.ts` holds data, drawing and driving together.

**Published for the kind**
- Monster truck: 1,500 hp and 12,000 lb ([facts of the largest series](https://www.monsterjam.com/wp-content/uploads/2023/12/Monster-Jam-Pounds-and-Power-Facts-ENGLISH.pdf)); tyres 66 x 43 in, 645 lb with the wheel, 23 psi, nitrogen dampers with 30 in of travel ([the same](https://www.monsterjam.com/wp-content/uploads/2023/12/Monster-Jam-Truck-Body-Facts-ENGLISH.pdf)). Ours: 5,443 kg, 20 psi, 30 in.
- Baja truck: rear-wheel drive, wheelbase 124 in, 6,000 to 6,200 lb, 26 in of travel in front, 31 at the rear ([a builder](https://masonmotorsports.com/?p=10028)); 40-inch tyres, live rear axle, three-speed automatic or sequential gearbox ([overview](https://en.wikipedia.org/wiki/Trophy_truck)). Ours: 3.15 m, 2,840 kg with the driver, 26 and 31 in.
- Rally car: 289 hp, 430 Nm, five gears, both axles driven ([a maker](https://skoda-motorsport.com/en/skoda-fabia-rs-rally2/powertrain)); 1,230 kg at least, 15-inch wheels on gravel ([class rules](https://www.wikipedia.com/wiki/Rally2)); wheelbase 2.56 m ([a maker](https://motorsport.hyundai.com/customer-programmes/rally2)). Ours: 1,305 kg with the driver.
- Forward-cab truck: wheelbase 3.85 m, 231 hp, 900 Nm at 1,400 rpm, dry clutch, eight gears, portal axles on coil springs ([data sheet](https://special.mercedes-benz-trucks.com/en/the-extreme-off-road-unimog/technical-data/start.html)); three locks engaged one by one, not felt in a 2D game ([overview](https://www.mercedes-benz-trucks.com/gb/en/trucks/unimog-offroad.html)).

**By the usual build of the kind, not from one source:** crawler (V8, three-speed automatic with a 3.8 to 1 transfer case, both axles locked, 40-inch tyres at 10 psi), dune buggy (air-cooled engine behind the rear axle, 168 hp, four gears, paddles at the back, ribbed tyres in front), farm buggy (belt drive with high and low, 25-inch tyres).

**Estimated:** resistance to pitch and roll, spring and damper rates (set so that each stands and swings as its travel asks for), what the axles take, engine curves between the published points, tyre stiffness, and what each tread is good at.
**Not as in the real ones:** the buggy and the Baja truck get two snow chains in the snow, or they would not get up; the monster truck does not steer at the back, for there is no sideways in a 2D game.
