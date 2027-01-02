# What the specification left open, and what was chosen

## Step 1: ground
- `course2d.js` ends with a CommonJS export. The build adds a modern export while loading it, so the file itself stays unchanged. `npm run check` compares its fingerprint.
- Bedded rocks are looked up by place instead of one by one. A test proves the height is identical everywhere.
- The lip beside a rut rises at 60% of the speed the rut sinks, as in the 3D game.

## Step 2: the truck at rest
- **Forces across the road.** The tyres hold the truck in its line, so forces across the road cancel out. What stays is the side slope (grip already spent, and sliding when it runs out) and the weight of the body swinging sideways above the tyres when it leans. That swing is limited by the grip.
- **An axle at the end of its tilt** passes its push on to the frame. Stopping the axle alone made trucks roll over in the ruts.
- **Contact of a leaning tyre** lies square to the ground, not in the plane of the wheel, because a wide tread rolls onto its shoulder.
- **`mesaStock` in trucks.json does not add up:** 1,900 + 105 + 205 = 2,210 kg, but `mass` is 2,230. It stands with 99.1% of its weight on the tyres, inside the 1% target. The number was left alone. Only tests use this truck.

## Step 3: driving
- "Speed in every gear" compares road speed with what the turning wheels and ratios give. The largest gap is tyre slip, under 1%.

## Step 4: off-road
- **Side slope under one axle** is shared by its two tyres. The walls of a rut push left and right tyre against each other, so they cost no grip.
- **Axle housings.** The specification does not mention them, but on a live axle the housing is the lowest part, and it is why Ridge in 2H hangs in the bog. Sizes come from the 3D game's `vehicles.js` (`src/data/housings.json`).
- **Belly.** The starting numbers (400,000 N/m, 12,000 Ns/m, friction 0.3) held up. In wet mud friction drops to 0.2 and the body sinks up to 15 cm, as in the 3D game. The underside is felt along the middle, the skid plates, halfway out and the sills. A log is pushed square to the belly, not square to the log, or it hooks.
- **Water** acts only on what is in it. A tyre is in the water when its lowest point is below the ford's level; `wading` is how deep the lowest point of the hull lies. A vehicle that flies over a stream loses nothing and splashes nothing.
- **Water drag** is the specification's `260*min(v, 9)*v` times the share that is under water: each tyre counts a quarter and the hull counts whole, the greater of the two holds, and a part 30 cm deep counts in full. The specification names no depth; the 30 cm are our own estimate. Half the drag is there at the 15 cm we used before, where all of it started, and wading through a ford takes as long as when the depth of the ground decided (within 2% for all 13 vehicles).
- **The splash** comes when the first tyre or the hull goes in faster than 3 m/s, once, and carries how fast that part went down.
- **Line control:** half the rolling speed, at most 0.5 m/s, within 1.2 m.

## Step 5: courses
- **Loose rocks** are a small solver of our own: gravity, friction, and 60% of the tyre's force.
- **Ridge in 4H and the ditch.** The target says it cannot pass. Both games stick at the same place in the middle of the road: 1006.2 m in the 3D game, 1006.2 m here. But a line half a metre to the side gets through in both. The 3D game was measured on fixed lines at 0, 0.35, 0.5, 0.8, -0.35 and -0.6 m: it passes at 0.5, 0.8 and -0.35. The test driver tries another line after getting stuck, and the 2D truck reaches it sooner. The test therefore holds the middle of the road, and also checks that another line works.

## Steps 6 to 8: the game on the screen
- **One camera for everything.** The view comes from the right side, 8 degrees above level. A place is drawn at `height x cos 8 - across x sin 8`. So the road shows its width, both wheel tracks and every rut, and the trucks (photographed from the same angle) fit without tricks.
- **The road is drawn from `ground(s, l)`**, 28 rows across and one column every 10 to 40 cm along, in three parts so that the left wheels, the body and the right wheels stand between them.
- **Low screens** show more than 9 m of road at a crawl, so that the truck stays clear of the gauges.
- **The trail starts at road pressure.** Letting air out is the player's first choice, and the game says so.
- **Stuck** also counts when the truck lies on its side, pedal or not. The winch then stands it up again.
- **Locks and crawl control** switch off when leaving 4L, if the truck cannot use them there.
- **"Back on the road"** in the race moves the truck 4 m back.
- **A tap shorter than one picture** still counts as a press.
- **Bow wave, dust and mud** (dust since 31 December in `dust.ts`, see below) are only decoration; everything else on the canvas is read from the simulation.

## Step 8: after a review by a second AI agent
- **Reverse** needs a standstill for 0.4 s when the brake was pressed to stop a moving truck, forwards or backwards. Before, the brake gave reverse gas to a truck that rolled back downhill.
- **Cost of an obstacle** is the sum of what each axle lost there, worst axle first, winch included.
- **Stuck** means the full waiting time in one go. The winch button leaves after half a second above 0.3 m/s.
- **Asking for the range you are in** while another one engages cancels the change.
- **Atlas:** the centre lock opens when going to or from 4L.
- **An axle blow** counts tyre forces only, not the housing touching the ground. No test covers this one directly.
- **Buttons act when the finger lifts**, because browsers send no click for a second finger.
- **Axle health is rounded down** on the screen, so 74.9% never looks like the 75% needed for three stars.
- **"Speed in every gear"** now compares the gearbox with the road in every gear of every truck. It used to measure only tyre slip.

## After the first drive on a real phone
- **Rolled trucks.** The side picture used to be squeezed flat as the truck leaned. From 30 degrees on, the truck is now shown by 21 photographs per paint, one every 15 degrees all the way round, stretched a few per cent so its outline changes smoothly. The physics did not change.
- **Angles** are kept within half a turn. A truck that rolled right over used to count as lying down for the rest of the drive, with the winch button on.
- **The winch** is offered only to a truck that is nearly at rest.
- **Reverse on hills.** On level ground holding the brake reverses after 0.4 s, as specified. On a slope above 7 degrees the held brake holds; reverse needs a new press.
- **The screen.** Range and gears are two see-through levers on the right, to tap or to pull. Aids stand on the left, gauges lie along the bottom, and every message uses one place under the course line. Tests hold the middle of the screen free on all seven sizes; the seventh, 750 x 312, is what a phone lying down has left inside the Claude app.
- **The jungle bends with the road,** so no flat gap shows on steep hills.
- **No steering.** The specification has two buttons to move across the road. The owner of the game had them removed: a side view does not need them. The driver keeps to the middle, weaves between the boulders, and tries 35 cm further left or right after getting stuck, which is what the test driver always did. Tests finish the trails with the pedals alone.
- **Stuck** also means five seconds of pedal within 30 cm, for a truck that shakes against a log and never stands still.

## New lands: desert, frozen pass, canyon
- They are not in the specification. `src/sim/lands.ts` builds them with the interface of the given course file, which stays untouched. Rules, stars and winch are those of the trail.
- **All numbers of these courses are our own estimates,** tuned until the test driver finished with healthy axles in all four trucks and Ridge in 2H got stuck where the sign asks for more.
- **Ground:** four optional values were added, `loose`, `hard`, `soft` and `ice`. The given courses do not set them, and the test driver's times on them did not change.
- **Grip:** ice 0.24, fresh snow 0.70, packed snow 0.74, deep sand 0.58, dunes 0.70, red rock 0.96 of dry dirt.

## A real 2D game (asked for by the owner; it replaces parts of the specification)
The owner drove the game and asked for a real 2D game: no sideways rollover, no view of four wheels, nothing that looks 3D. This overrides the camera at 8 degrees, the row of the road seen across, the lean gauge and the bumper view described above.
- **Two grounds.** `new Ground(name)` is the specified ground with a left and a right side; all physics targets of the specification still run on it, with the four-wheel truck, unchanged. The game uses `new Ground(name, true)`: one line, taken 0.85 m right of the middle, for both sides.
- **The truck** in the game has `planar = true`: lean, lean speed and axle tilt are zero. Nose and tail still rise, dive and can tip over. Forces, gearbox, tyres and damage are the same code.
- **Obstacles that differed only from left to right** got a shape along the road: the side slope became long rollers, crossed ruts became holes, two planks a bridge with two boards missing, the gully three gullies. They keep place, length, range and calm speed.
- **Edges are worn round** over some 25 cm and no face is steeper than the tyres can hold there: 0.70 of the grip going up, 0.85 at obstacles that ask for 4L, and half as much again going down, bedded stones are 15% lower, loose stones half as big. Reason: both wheels of an axle now meet an edge at once. Before this, trucks got trapped at several places.
- **The range lever.** With left and right wheels on the same line no wheel hangs in the air, so Ridge in 2H gets further than the specification says. A careful player in 2H still fails at 7 of the 11 trail obstacles (climb, ruts, logs, bog, steps, ditch, drop) on hard and on soft tyres. Side, rocks and ford can be passed in 2H, and the boulders on hard tyres; the specification does not allow the boulders. A careful Ridge in 4H gets past every obstacle of every land; the specification stops it at the ruts and the ditch. So 4L makes the hard places easier, with more control at a crawl, but no longer decides them. The signs keep asking for the range of the specification. On the specified ground its 2H tests still hold.
- **Axle locks** tie left to right, which are one now, so the button is gone. Only Atlas keeps one, its centre lock outside 4L.
- **A second test driver**, `tests/player.ts`, plays this game with gas, brake and range lever only. The given `driver2d.js` was tuned on the other ground and feeds too little gas here; it still drives all specified tests.
- **The canyon slab** starts more gently on both grounds, because one truck stuck at its foot. Rushing it no longer costs axle health, so the tests for haste were moved to the ground the player drives on, and there ten obstacles are checked instead of four.
- **Light.** The trucks are photographed three times: light of the sky, light of the sun, and the direction each spot faces. The game puts them together with the sun of each land, and as the truck pitches or a wheel turns the light stays where the sun is.
- **Mud** (`src/view/mud.ts`) is a map of 128 x 56 spots on the bodywork and 24 sectors on each tyre. A wheel throws mud at the angle at which it goes in, measured against level water or against the road two metres ahead. Clods stick where they hit. Standing water rinses only spots below its level, drops only the spot they cross. It changes nothing in the physics.
- **Gone because it looked fake:** cacti, spruces drawn with strokes, round fuzzy bushes, stair-stepped shadows and tree edges, streaks on the dunes.

## 2H, 4H and 4L against the laws of mechanics (asked for by the owner)
`tests/drive4x4.test.ts` works out what each range must do from weight, measurements and gears, and compares the game with it.

| Law | Game |
| --- | --- |
| 2H climbs until the friction of the rear axle ends: 6.8, 12.3 and 18.1 degrees for Ridge at grip 0.3, 0.5 and 0.7 | 6.5, 12 and 19 degrees |
| 4H climbs with the friction of all the weight: 15.8 and 25.8 degrees for Ridge at grip 0.3 and 0.5 | 17.5 and 26 degrees |
| 4L climbs no steeper than 4H, because gears make force, not grip | 17 and 26.5 degrees |
| 4L turns the wheels with the low ratio times the force of 4H: 2.57 (Atlas 2.62) | 2.56 (2.60) |
| Rear axle on ice: 2H spins, 4H drives off with the front axle | 1.0 m against 8.3 m in five seconds |
| Gear drag holds the truck back downhill: 15 degrees, both feet off, first gear | Ridge 71 km/h in 4H, 12 km/h in 4L |

Four errors came out and were corrected. They were in the specified formulas too:
- **The locked transfer case slipped.** The specified coupling lets the axles turn at different speeds under load. In the game front and rear are now joined by shafts that twist a few degrees and never slip.
- **Power out of nowhere at Atlas's open centre.** Its input turned at the plain mean of both axles, not at the mean weighted 40 to 60.
- **Friction in the gears pushed downhill.** The 10% loss was also taken off engine braking. Friction works against whatever turns the gears, so the wheels now feel a ninth more than the engine's drag, not a tenth less.
- **The push flickered in 4L.** Where the converter nears its coupling point, its force jumped to and fro by over 1,000 Nm per wheel from slice to slice, which also cost speed. The game now solves for the push that fits the speed at the end of the slice. Speeds agree within 2% with a run cut 16 times finer.

The first and the last correction work in the game only (`planar`); with the first, the four-wheel truck missed two of the specified targets. The second and third work everywhere, and all specified targets still hold.

A snapped axle leaves the drive to the other one in 4H and 4L.

**What stays simplified:** the feelers of a tyre read an even slope up to a degree too flat, so trucks climb up to two degrees steeper than the law on slippery ground; this comes from the specified contact and all its targets rest on it. One axle never turns left against right, so there is no binding in bends on dry road in 4H. Engine drag follows one formula for all engines. The size of grip on clay, mud, sand and snow is estimated.

## After fifteen whole games (30 December)
Fifteen games with different trucks, lands, screens and ways of driving showed these faults, now corrected:
- **The winch came too late** for a truck that rolls to and fro in a hole: up to 85 seconds. Twelve seconds of pedal without getting a metre further are now enough.
- **The winch gave no advice.** Five of the fifteen players hung at the same place for the rest of the game, though each obstacle can be passed. After a winch the game now says what to change, and something else each time in a row: range, tyres, run-up or more gas. After a snapped axle it says to go slower, or to use less gas.
- **After a winch the truck was off the screen** for a moment. The camera now goes there at once.
- **Bare rock ended in a wall, ice in a blue line down to the bottom, and the bridge in thin stripes.** Rock and ice now run out in a wedge.

## Clash Monster (30 December)
- **Two trucks in the list, not a switch:** with roof and with cage they differ in tyres, axles, springs, weight and best times, so each is a truck of its own.
- **Real size and parts, our own shape.** Sizes, angles, gears and parts are facts. The body is drawn anew, without the maker's name, badge, slotted grille or tyre lettering, as for every truck here.
- **`trucks.json` stays as given;** the new ones are in `own-trucks.json` and stand behind the first four, so saved choices still fit. A colour that is missing or damaged in the save becomes the first paint.
- **A tread can be good at something** (`tyre.tread`). Tyres without it, all of the first four trucks, grip as before.
- **86 and 97 to 1 in first gear of 4L,** 1.6 to 1.9 times as low as the lowest truck of the specification (52). The four-wheel test truck then needs the same steady converter as the game, or its push flips from slice to slice; `truck.ts` uses it above 60 to 1, so the four given trucks are untouched.
- **The front shafts of the hard top were set too weak at first** (5,600 Nm, a guess). With the shorter factory travel the four-wheel truck lifts wheels in the deep ruts of the trail (214 m), the locked front axle sends everything to one wheel, and the guess cost it 12% of its health. It was twist at crawling speed, neither a blow nor the bump stop. The limit now follows from the thickness of the real shafts (`docs/NUMBERS.md`): 6,300 Nm, and the axle comes through sound.
- **The published angles fit each other:** approach, breakover, departure and clearance come out of one body on its real wheels.

## Soft ground (31 December)
- **Terramechanics in our own engine,** not a ready-made one: general 2D engines have joints and collisions but no soil. Mud, sand and fresh snow now push back by published soil numbers instead of one grip value; dry clay and rock keep theirs.
- **Only the flat game uses it.** The four-wheel truck of the specification keeps the grip it was tuned with, or its targets would mean nothing.
- **Soil gives way ahead of a tyre.** Without that every tyre would climb the front wall of its own rut and stop in 20 cm of fresh snow. What pressing the rut costs is added as drag.
- **Snow and ice grip as measured,** 0.35 and 0.09 at best, where they had 0.59 and 0.19. The frozen climb and drop are gentler for it (at most 0.22 of rise per metre), the wind has filled the steps, and stones lie half buried. In exchange 2H does not get up, and most trucks hang there once when floored; Clash Monster gets up either way.
- **Two stories about rushing on snow changed.** From a standstill nobody gets fast on snow any more, so the ruts are now entered at 29 km/h, with the same limit. Rushing the drifts no longer hurts an axle, since fresh snow is soft; now it digs in a player who floors it in 2H.
- **`tests/player.ts` has a lighter foot on snow:** it remembers how much gas made the wheels spin and stays a little below, as a careful driver does. In deep fresh snow it stays on the gas like anywhere else.
- **The winch says "less gas" only to someone whose wheels were spinning,** and never in deep fresh snow, where more slip gives more push.
- **A hop over soft ground** used to lift the ground under the tyre and hit it on landing; a wheel in the air now remembers how deep it had sunk.

## On an iPhone in Safari (31 December)
- **Safari floats its address over the top middle** of a phone lying down and takes every tap there, the winch button included. Outside a home screen app the course line now stands beside the clock and everything the game says lies below 58 px. Size of the address read from a player's picture: 185 x 45 points from 8 points down.
- **The picture fills the whole screen,** under the notch and the home bar; controls and words keep clear of both.
- **Every control in the drive ignores scrolling, long presses and double taps.** A thumb that rolled a little used to become a scroll, and the press was lost.
- **Sound plays with the silent switch on,** as in a music player, because the game has a sound button of its own. With that off, the player's own music goes on. After a phone call the next touch brings the sound back.
- **The engine is heard on the loudspeaker of a phone.** At idle nearly all of it lay below 150 Hz; its overtones between 400 and 4000 Hz are now part of the sound.
- **Netlify's own badge** covered 4L and the gas pedal. It belongs to the host, not the game, and is turned off in the project's settings there.

## Dust (31 December)
- **No physics engine for it.** The game already knows the load, speed and slip of each wheel, and that is what raises dust. Each cloud is one picture with a place, a speed and a size; a second of it costs the processor about half a millisecond.
- **Raised** by rolling and by scrubbing, times the load, on dry ground only. Mud, water, ice and wood give none, bare rock hardly any, fresh snow more than packed. A tyre out of the ford or the bog stays clean for five metres and is dry after thirteen. A landing after more than a tenth of a second in the air raises a burst.
- **Fades by spreading:** a cloud grows and the same dust covers more, so more light comes through. The truck drags air along, further back a light wind is left.
- **Limits for a phone:** at most 80 clouds, and all together they may cover the screen less than three times (measured: 2.5 at most in 100 seconds of the desert with a careful player). A first version reached six. The fuller the screen, the fewer new clouds come, each holding more; clouds off the screen are not drawn.
- **Decoration only.** How much a wheel raises is tuned by eye, not measured.
- **Each surface has its own cloud** (1 January 2027). `surfaces.ts` says what lies under a wheel and what comes of it; the dust asks there. Powder snow is a low veil: none below 15 km/h, under the hubs of a pickup at 30, down again in about a second. A tyre that only rolls through a drift slips up to 2.5 m/s, one with the gas on the floor 3 to 4, so spinning counts from 2.5.

## Snow in the air (1 January 2027)
- **What a wheel throws depends on the ground**, not on how wet it is: `surfaces.ts` has the numbers, `lumps.ts` works out how many, how fast and how big. Mud and water keep their own way in `scene.ts`; sand, dirt and rock keep their few specks until they get an entry.
- **Fresh snow:** lumps of 3 to 12 cm. A wheel that drives into a drift faster than 5 km/h pushes up a wave by the same rule as mud, pushed harder so that it shows in front of the bumper; it never flies over the roof. A wheel that spins throws lumps backwards at the speed of its tread. Big ones break into three where they land.
- **Packed snow:** crumbs above 20 km/h or when the wheel spins. **Ice:** chips in a flat fan, only when the wheel spins or rolls on chains.
- **Limits:** one wheel throws at most 160 a second of each kind. Measured at 30 km/h through the drifts of a new drive: 286 to 348 of the 520 bits at once in 90 drives; the most seen was 477, over drifts already dug up by earlier drives.
- Tuned by eye, not measured.

## Snow on the truck (1 January 2027)
- **The map of the mud also knows snow:** its blue channel holds how much of what lies on a spot is snow. An amount, not a yes or no, so that the edge of a patch of snow does not turn into mud where the picture blends two spots. Mud alone counts and looks as before.
- **Tyres:** fresh snow fills the tread within a few turns, packed snow leaves a film. Above 40 km/h it flies out again: a full tread is clear after about 4 seconds at 60 km/h.
- **Bodywork:** lumps stick where they hit, and each one leaves some powder in the arch of its wheel. Thick round the wheels, thinner up the sides, hardly any on the cab, so the driver stays to be seen. Where the cab is follows from the highest points of the hull.
- **It comes off** in pieces, sooner on a rough road, slowly on the warm bonnet, and at once where the ford reaches it. Splashes leave it alone: the issue asks for snow above the water to stay. Every engine is taken to be in front, also in the buggies.
- **Mud on the frozen pass is slate blue** like the banks of its ford. It was white, and nobody could have told it from snow.

## Physics in Rust (31 December)
- **Moved, not rewritten.** Truck, drivetrain, tyres, soil, ruts and loose stones do in Rust what they did in TypeScript. The game runs them as WebAssembly, 103 KB inside the script. Courses, rules, screens and drawing stay in TypeScript: they change often and cost little.
- **How it was compared.** An independent review drove both side by side on the same ground, the old code with the same sine and power: 90 drives, 1.8 hours of play, every number of the truck at every step. 88 are equal to the last bit, two differ from the 16th digit on. In the game itself the course is now sampled every 4 cm, which moves it by less than a thousandth of a millimetre; a truck on rock magnifies even that, so whole drives part in detail. Over 90 whole courses the stars, medals and winches were the same and the mean times within half a second.
- **The same everywhere.** Sine, power and the rest come from one library compiled in, so no phone uses its own. `tests/tape.test.ts` records drives in WebAssembly and `core/tests/replay.rs` replays them as an ordinary program: every number is the same to the last bit.
- **Speed, measured on one server, not on a phone:** a second of play took 2.9 to 4.0 ms of physics before and takes 1.3 to 1.7 ms now, 2.1 to 2.5 times less. Drawing was and is the larger part, so this alone does not make a slow phone smooth.
- **The course is handed over as a strip,** a point every 4 cm with what lies there. The physics never has to ask back while it drives. Only the surfaces of the tests are asked, call by call.
- **No binding generator.** Plain numbers in shared memory, found by name, so reading the truck for the picture costs nothing and no glue code has to be shipped.
- **Tests that changed with it.** That brakes add no push in reverse is now tested in Rust, where a single slice can be looked at. The tests of the specification's wide ground use `tests/wide.ts`, and the game's own ground got the same stories about ruts plus a comparison of the whole course as drawn and as felt. The formula for tyre stiffness is checked on a parked truck instead of against itself. No limit was loosened.
- **A physics that does not start is said out loud.** `start.ts` loads the game and shows a message and a retry button when WebAssembly is switched off or the memory for it is refused.
- **Against the specification,** which asks for TypeScript: the owner decided on Rust for the physics.

## Android (31 December)
- **Capacitor 9, not 8 as planned,** since it is the current one. It asks for Node 24 to build; the game itself does not.
- **One small plugin of our own** instead of five ready ones. The game needs seven calls: shake, load, save, stay awake, leave, the back button and heat. The ready vibration plugin knows three strengths only, too coarse to feel an axle load up.
- **Vibration only says what is true.** Each push comes from the truck's own numbers. A smooth road is silent, and the motor rests most of the time.
- **Dots, not effects.** One picture takes 0.7 to 0.9 ms of script and about 15 drawing calls on the server, so what is left for a phone to save is the number of dots painted. The game takes away sharpness in steps down to 55% per side and keeps every effect.
- **Not measured yet:** pictures a second, heat and battery on a real phone.

## Seven vehicles (1 January)
- **Chosen by the owner:** rock crawler, rally car, dune buggy, farm buggy, monster truck, Baja truck, forward-cab truck. Each has the mechanics of its kind and no more: only the forward-cab truck has crawler gears and portal axles (its three locks are in the data but do nothing in the flat game, where no wheel has a partner beside it), the crawler has both axles locked for good, the buggy and the Baja truck push with the rear wheels only, the rally car and the monster truck have no low range.
- **New in the physics,** because these need it: other wheels at the back than in front, a friction clutch in place of the converter, a belt drive, springs of nitrogen, axles that are always locked, a tread for sand, and a load each tyre is made for. The six first trucks do not use any of it: 30 whole courses with them were the same to the last bit before the next point.
- **An axle never leaves the truck.** The lower stops held only 9,000 N a side, so after a hard landing an axle could hang a metre and more below the body, in the old trucks too. Past the stop they now hold 200,000. Calm drives are not touched by it.
- **Who works a clutch shifts up on a hill only with speed to spare,** because the hill takes speed while the clutch is open. A turbo wakes up early in an engine that turns slowly.
- **A place that asks for 4L is not closed to a vehicle without it.** The sign stays; it rolls through with a run-up. A careful player finishes all four lands in each of the seven with three stars, no tow and healthy axles, and wins a medal in the race.
- **The six first trucks stay at the head of the list,** so saved choices still fit.

## One drawn look (1 January, asked for by the owner)
- **Everything is drawn now:** lands, trucks, ground. It replaces the photographs and scans of the first look, and with them the lighting worked out per dot. The specification asks for late sun, haze and moss; the owner's drawings decide instead.
- **The ground is still what the tyres feel.** Its line comes from the simulation, with ruts, holes and stones. Each soil has its own drawing along that line: clay, mud, deep sand or snow, rock, ice, boards.
- **Skid plates are drawn where the simulation has them,** up to 12 cm below what the drawings show, so nobody scrapes on something unseen. Every upper corner of the body that can hit lies within 6 cm of the drawn outline. **Not so at Clay's bumpers:** there the body of the specification reaches 20 cm further than the drawing.
- **Mud lies in flat patches** with a ragged edge, darker while wet; the lines of the drawing show through.
- **Lighter.** 13 vehicles and four lands take the 4.7 MB that six vehicles and four lands took. Before the first drive 560 KB of pictures are loaded instead of 1,390, and one picture takes about 0.5 ms of script and 12 drawing calls on the server instead of 0.8 and 15. Only the chosen vehicle, paint and land are loaded.

## Pedals and lost fingers (1 January)
- **The browser's list of fingers on the glass decides who is still on a pedal.** A phone may swallow the end of a touch when one of its own gestures cuts in. At the next touch anywhere a finger that is no longer in the list is forgotten, also when another one rests on the same pedal. No timer does this: holding the gas for a minute is normal.
- **The newest finger on a pedal has it.** When it is gone, a thumb that is still there takes over, as hard as it last pressed. The same holds for a mouse or a pen, which the list of fingers need not name.
- **A pause presses nothing but forgets no finger.** A thumb that stayed on the pedal counts again after *Keep driving*, without moving.

## Boards and signs (2 January)
- **A sign speaks the language of the vehicle.** The board beside the road and the sign at the top both ask `Game.asks`. It answers with a stop of the vehicle's own lever: *4H* or *4L*, and *RWD* or *4x4* where the lever has only one stop. Where the course asks for 4L and the vehicle has none, it says *Slow*. So Gravel Fox and Big Rumble read *4x4* instead of *4H*, as on their lever.
- **A change of vehicle puts up new boards,** nothing else: trees, stones and trunks stay.

## A rollover costs something (2 January)
- **A rollover** is 0.3 s of contact between the roof and the ground, within 60 degrees of flat on its back, before the wheels carry the truck again. Standing on nose or tail, a wheelie and a full turn that lands on the wheels cost nothing.
- **In the race** the run is stopped a second later. The truck stands where it last had all wheels down for a tenth of a second, and the clock gets 5 s more. With half a second, the first try, a truck at full gas went back by up to 1.4 km: it hops all the way.
- **On a trail** it counts as a winch at once, also when the truck comes back onto its wheels by itself. The winch that then fetches it is the same one, not a second. An accident is over once the truck has been the right way up for a second.
- **Nothing counts upside down:** no checkpoint, no finish, no obstacle. Whoever slides over the finish of a trail on the roof is winched back before it.
- **The roof digs in** with a friction of 0.8, and that force acts on the balance point. At the edge of the roof it threw eight of 13 vehicles back onto their wheels, and they rolled on at up to 30 km/h.

## Medals reward good driving (2 January)
- **A hard blow costs 10 s in the race.** It is one when the tyres carry more than 5 times the weight of the truck: a hard landing, or the foot of a hill at full speed. The measure is the same for a farm buggy and a truck of eight tonnes.
- **Why time, and neither less power nor wear.** Both were tried first, at full gas in all 13. Half the power for 2 s, or even a tenth of it for 8 s, made some runs slower and others quicker, since a slower truck rolls over less: with the 2 s Mesa came down from 114 to 88 s. Wear does not touch Rock Spider and Dust Chaser at all, whose axles stay below their limit even after three seconds in the air.
- **Softer tyres are no way round it.** They take the peak off the same fall, so with a fixed limit Iron Goat at 42 instead of 60 psi had no hard blow at full gas and won gold in 128 s. Now the limit comes down with the pressure, from 5 to 4 times the weight, and the same run takes 158 s. At the pressure the race starts with nothing changes, nor do the medals. The price: at 62 km/h on nearly flat tyres the careful player takes more blows. At road pressure and after one tap on Tyres he wins bronze in all 13, after two taps he misses it by 2 to 3 s in two, and at the lowest pressure he misses it in five.
- **A full turn that lands on the wheels stays free,** however hard it lands, as decided with the rollover.
- **Gold is for the one who lifts.** The quick driver of the tests needs 83 to 132 s and takes 0 to 2 hard blows. Full gas from the start needs 140 to 194 s at road pressure and wins no gold in any range and at any tyre pressure, and silver only in Iron Goat, which is too heavy and too slow to jump far.
- **Bronze follows the careful player,** not the quick one. At 62 km/h he needs 1.6 to 2.2 times as long as the quick driver, so the best time plus 35% would have left him without a medal in all 13.
- Times that players have stay stored, also those from before this change.

## The pedals say when they swap (2 January)
- **In reverse the left pedal reads *Reverse* and the right one *Brake*,** because that is what the physics makes of them. Both plates turn yellow for 0.8 s, our own estimate, whenever the names change. A new game starts with the forward names and without the colour.
- ***Reverse. Gas brakes now.* comes once a game,** and the physics says when (`backing`): the brake is still held, for 0.4 s since reverse came in and the truck stood, and the truck rolls backwards at 0.6 m/s or more. Slower than that gas drives off forwards at once, so the sentence would be wrong.
- **Nobody who lets go within 0.4 s of the standstill sees it,** in any vehicle. The speed alone did not hold that: the 0.4 s before reverse count from 0.5 m/s, so a gentle stop has used them up before the truck stands, and Big Rumble drove backwards at 0.6 m/s after 0.3 s. Whoever holds on after a stop reads it after 0.4 to 1.6 s, depending on the vehicle and on how hard the brake is held.
