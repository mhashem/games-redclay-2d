# Red Clay Run 2D: agent prompt and full specification

Dec 28, 2026 · @Mahdi

## The prompt

Copy this and give the agent the four tabs of this document with it.

```text
Build "Red Clay Run 2D", a side-view off-road driving game for the browser, on phone and desktop.

The player drives one of four real-feeling 4x4s over a jungle trail of eleven obstacles, or races a second course against the clock. The trail is about care, not speed: choose the range (2H, 4H, 4L), lock the axles, let air out of the tyres, pick a line and crawl. Too much gas or too hard a hit breaks an axle.

You have four files:
1. The specification: rules, physics formulas, controls, picture, sound and tests.
2. trucks.json: every number of the four trucks, plus two factory versions used only by tests.
3. course2d.js: both courses as finished code. Use it unchanged.
4. driver2d.js: an automatic driver for the tests.

What matters most, in this order:
1. The physics matches the specification and passes its targets.
2. Every behaviour has an automated test written as a user story.
3. It plays well by touch on a phone.
4. It looks realistic, and the picture shows exactly what the simulation does.

Rules:
- Write the truck's physics yourself from the formulas, at 240 slices per second. Do not use a 2D physics engine for the truck. You may use one for loose rocks and branches.
- Simulate all four wheels. Left and right wheels run on their own strips of ground, so the axles tilt.
- Take every truck number from trucks.json. Do not invent, round or "improve" one.
- Keep the simulation free of graphics so that it runs in Node.
- Use TypeScript, PixiJS for drawing, Vitest and Playwright, unless the project already uses something else.
- No car maker's names, badges or body copies. Only your own or CC0 art and sound.
- Follow the build order in the specification. One branch and one pull request per step. CI must be green before a merge.
- Never weaken a test to make it pass. If a target looks wrong, show the measurement and explain why.
- If the specification leaves something open, choose the simplest option that feels like a real 4x4, and note it in the pull request.

Start with AGENTS.md, CI and step 1 of the build order. After each step, report which targets passed, with the measured numbers next to the target, and what you had to decide yourself.

The game is done when all targets pass for all four trucks, the browser tests pass on all six screen sizes, and a person can finish the trail with three stars on a phone.
```

## The game in 2D

Red Clay Run 2D is a side-view off-road simulator. The player crawls one of four trucks over eleven jungle obstacles with the right gear, tyre pressure and healthy axles, or races the clock over 2.4 km of red dirt. It must feel like a real 4x4: slow, heavy and mechanical, never like an arcade hill climber.

**Side view, but four wheels.** The camera looks at the truck from its right side, so it drives from left to right on the screen. The simulation still carries a left and a right wheel on each axle, each on its own strip of ground, so cross-axle holes, a hanging wheel, diff locks and tipping all survive. The player sees this in a small rear-view gauge that draws both axles tilting.

| In the 3D game | In 2D |
| --- | --- |
| Position in three directions | Along the road (s) and height (y) |
| Pitch, roll, yaw | Pitch and roll. No yaw |
| Four wheels on a 3D surface | Four wheels on `ground(s, l)`, where l is the distance across the road |
| Steering wheel | A line control: moves the truck up to 1.2 m left or right, only while it rolls |
| Bends in the road | None. The road is straight, with the same obstacles in the same order |
| Side slope | Ground that rises to one side. It rolls the truck and uses up grip |
| Engine, converter, gearbox, transfer case, diffs, lockers | Identical, same formulas and numbers |
| Springs, dampers, axles, tyres, pressure, ruts, axle damage | Identical, in the pitch and roll planes |
| Jolt physics engine for body contacts | A small hand-written solver for the truck; an off-the-shelf 2D engine only for loose rocks |
| Babylon.js | Any 2D renderer |

The reference is the 3D game at [github.com/mhashem/games-redclay](https://github.com/mhashem/games-redclay), branch `main`. Its `web/vehicles.js` and the drivetrain part of `web/car.js` can be reused as they are. This document stands on its own if the repository is not at hand.

## Physics

Units are metres, kilograms, seconds, newtons and radians. Tyre sizes are in millimetres and pressure in psi, as in the truck data. Game time advances in steps of 1/120 s, each split into two slices of `dt = 1/240 s`. Integrate semi-implicitly: new speeds first, then positions from the new speeds. Never tie the simulation to the frame rate.

Helpers used below: `clamp(v, a, b)`, `lerp(a, b, t)`, and `smooth(a, b, v)`, which is `t*t*(3 - 2t)` with `t = clamp((v - a)/(b - a), 0, 1)`.

### Bodies and state

- **Frame:** mass `sprung`, position s and y of its balance point, pitch, roll and their speeds.
- **Axles:** each has its own mass `m`. It moves up and down along the frame’s own up direction (heave `d`) and tilts (`t`). A live axle resists tilting with inertia `I`. On an axle marked `ifs`, the two wheels move independently, each with mass `m/2`.
- **Wheels:** four spin speeds `om`. Wheel inertia is `wheelI`.
- Forces along the road pass straight from axle to frame, so use the full `mass` for motion along s.
- `Lf`, `Lr` and `cg` in the truck data belong to the whole truck. Derive the frame’s own balance point first:

```js
back = (front.m*Lf - rear.m*Lr) / sprung          // frame balance point sits this far towards the tail
Lf_s = Lf + back;  Lr_s = Lr - back
cg_s = (mass*cg - (front.m + rear.m)*axleY) / sprung
L = Lf + Lr
front.rest = (mass*Lr/L - front.m) * 9.81 / 2 / front.spring   // spring squash standing still, per side
rear.rest  = (mass*Lf/L - rear.m)  * 9.81 / 2 / rear.spring
Ipitch = max(I[0] - front.m*Lf*Lf - rear.m*Lr*Lr, 0.55*I[0])
Iroll  = max(I[2] - front.I - rear.I, 0.55*I[2])
```

Wheel centres rest at height `axleY` in the frame’s drawing coordinates, where `cg` is measured from the same zero. The ground is `R` below the wheel centres, less the tyre’s own squash.

### Springs and dampers

For each side of each axle, `x` is how far that side has moved up from rest and `v` its speed. For a live axle, `x = d + side*base*t`, with side = -1 or +1.

```js
f  = max(0, spring*(rest + x))
f += v > 0 ? bump*(x > 0.55*up ? 1.8 : 1)*v : rebound*v
if (x > up)    f += stop*(x - up) + 5000*max(0, v)           // rubber bump stop
if (x < -down) f += 0.6*stop*(x + down) + 3000*v             // droop stop, may pull
f  = clamp(f, -9000, 70000) + side * sway * t/(2*base)       // anti-roll bar
```

The spring only pushes; the damper and droop stop can pull. Keep `f` continuous, or the wheels hop. Limit axle tilt to `tilt`. The front bar opens by itself in 4L under 8.5 m/s when `swayOff` is true.

### Tyres

Each tyre feels the ground at five points along its length (`feel`, default -0.84, -0.5, 0, 0.5 and 0.84 times R) on two strips, inner and outer, at `l ± 0.62*foot/2000`.

```js
d(e)  = ground(s + e, strip) + sqrt(R*R - e*e) - wheelY       // how deep each feeler is pressed
pen   = average of the two strips' deepest d;  hard = the deeper one
Kz    = (0.00028*psi*6.895*sqrt(foot*od) + 3.45) * 9806.65    // Rhyne: stiffness from size and pressure
N     = Kz*pen*ny + (hard > 0.8*wall ? 700000*(hard - 0.8*wall) : 0) - tyreC*vn
N     = clamp(N, 0, 20*mass);   wall = (od - rim)/2000
```

`ny` is the upward part of the ground’s normal and `vn` the wheel’s speed along that normal. Find the contact point between feelers: where the local slope `g'` satisfies `e = R*g'/sqrt(1 + g'*g')`, kept inside that feeler’s own cell, then averaged by depth. Using the nearest feeler alone makes the truck gain energy when it coasts.

The tread behaves like bristles that bend, then slide:

```js
sl   = om*R - vt                                              // slip speed
z   += (sl - z*abs(om*R)/relax) * dt
kb   = bristle * (0.55 + 0.45*clamp(psi/35, 0.2, 1.1))
Fx   = kb*clamp(N/5000, 0.15, 1.6)*z + bristleC*sl*clamp(N/5000, 0, 1)
muE  = mu*grip * (0.84 + 0.16*exp(-(sl/3.5)^2)) * (1.06 - 0.06*N/5000);  muE = max(muE, 0.4*mu)
side = N * abs(tan(ground slope across the road))             // grip already spent holding a side slope
lim  = sqrt(max(0, (muE*N)^2 - side^2))
if (abs(Fx) > lim) { k = lim/abs(Fx); Fx *= k; z = clamp(z*k, -0.08, 0.08) }
```

When `side` exceeds `muE*N` on most wheels, the truck slides sideways: move its line downhill.

### Ground under the tyre

`wet` is 0 to 1, `loose = 1 - grip`, `rock = clamp(stone*40, 0, 1)`, `soft = clamp(1 - psi/35, -0.2, 0.85)`.

| Surface | Grip `mu` | Rolling drag |
| --- | --- | --- |
| Packed clay | 0.80 | 0.024 |
| Mud (wet = 1) | 0.45 | 0.05 |
| Rock | 0.88 | as the ground around it |
| Under water in a ford | 0.60 | 0.024 |
| Dry asphalt (test pad only) | the truck’s `asphalt` | 0.013 |

Blend clay to mud by `wet`, then to rock by `rock`. Off asphalt, multiply grip by `1 + 0.18*soft`. Add `0.008*max(0, 35/psi - 1)` to rolling drag, or 0.007 on asphalt.

Soft ground gives way, and the hole stays until the course restarts. Skip this on rock, in fords and on asphalt.

```js
q    = min((psi + 4)*6895, N / (foot/1000 * 0.22))            // pressure under the tyre
give = lerp(1/4.5e7, 1/1.35e6, wet) + loose*6e-8
dig  = min(abs(sl), 5) * (0.0012 + 0.10*loose + 0.045*wet) * 0.6   // a spinning tyre digs
want = min(q*give + dig, 0.012 + 0.28*loose + 0.27*wet)
have = print(s, l)                                            // depth already pressed here
if (want > have + 0.0015) press(s, l, foot/2000, want, min(1, 11*dt))
drag = 0.95*max(0, want - 0.7*have)
Fx  -= (roll + drag) * N * clamp(2*vt, -1, 1)
```

Store prints on a grid of 0.15 m along and 0.12 m across the road. `press` moves each cell under the tread towards `want` by the given share, and raises a lip of 22% of the depth just beside it. `ground` includes prints, so the rear wheel feels the front wheel’s rut.

### Engine to wheels

```js
ratio = gear * (low range ? low : 1) * final                  // reverse uses `reverse`, negative
shaft = average spin of the driven wheels * ratio
sr    = clamp(shaft / max(20, eng), -1, 1.6)                  // eng = engine speed in rad/s
```

1. **Turbo:** `spool = gas*clamp((rpm - 900)/900, 0, 1)`. Boost follows it at rate `3.2 + rpm/700` rising, 7 falling.
2. **Engine:** `Te = torque(rpm) * (1 - turbo*(1 - min(1, boost/max(0.05, gas)))) * gas * clamp((redline + 150 - rpm)/150, 0, 1) - (12 + 0.011*rpm)*(1 - gas)`. Below idle add `1.2*(idle - rpm)`. `torque(rpm)` joins the points in the truck data with straight lines.
3. **Launch limit:** if `launch` exists, multiply the driving torque by `lerp(launch, 1, clamp(speed/22, 0, 1))` in gears 1 to 4 of high range.
4. **Torque converter:** `pump = stall*eng^2*(1 - max(0, sr)^5)` and `turbine = pump*max(1, 1.95 - 1.12*max(0, sr))` while `sr < 1`. Above 1, `pump = -1.5*eng*(sr - 1)` and `turbine = max(-140, pump)`.
5. **Lock-up:** if `lockup` is true, in gear 2 and up of high range with `sr > 0.86` and shaft above 125 rad/s, replace the converter with `clamp(9*(eng - shaft), -260, 560)`. Release it at over 92% gas below 2,400 rpm.
6. **Engine speed:** `eng += (Te - pump)/engineI*dt`, never below 60 rad/s.
7. **Output:** `out = turbine*ratio*0.9`, zero while the range is changing.
8. **Oil heat:** `atf += (max(0, pump*(eng - shaft))/9000 - (atf - 85)*(0.010 + 0.0012*speed))*dt`, starting at 85 °C, at most 150. Engine torque falls by up to 60% between 130 and 142 °C.

**Gear changes.** A shift lasts `shiftTime`, with gas cut to `shiftCut` (0.2 if absent). `ped` follows the gas pedal: 5 per second up, 1.6 down, or 0.9 down above gear 3. Automatic shifts up at `1650 + (redline - 2100)*max(0.7*gas, ped)^1.25` rpm of the shaft, plus 900 when braking, plus 2,300 with `gradeHold` on a closed pedal downhill in low range. It shifts down when the lower gear would turn below 78% of that point. Wait 0.35 s between shifts and never shift up while the wheels spin. Manual refuses a gear that would pass `redline - 150`, and drops towards first below 620 rpm.

**Sharing torque.**

- 2H feeds the rear wheels only. 4H and 4L tie front and rear with a stiff coupling: 65 × wheelI per rad/s of difference, at most `2600 + 0.4*mass` Nm.
- With `centre` (Atlas) and the centre open, 40% goes forward and 60% back. The coupling then holds at most `80 + 0.33*abs(out)` Nm. Low range always locks the centre.
- An open axle differential gives both wheels the same torque, with 14 Nm per rad/s of friction, at most 140 Nm.
- A locked one couples them at 80 × wheelI per rad/s, at most `1.5*mass*R/0.42` Nm.
- Lockers engage in the steps of `lockers`: R is rear, RF is rear and front. With `lockLow` they work only in 4L. Without it they also work in 4H below 9 m/s.
- With `atrac`, in low range with the axle open, brake the faster wheel by `(difference*R - 1.3)*900` Nm and send 80% of that to its partner. Limits are 1,000 Nm front, 1,500 rear.
- High-range traction control cuts gas once a tyre slips more than 1.8 m/s: `clamp(1 - (slip - 1.8)/3.5, 0.22, 1)`.

**Wheel spin:** `om += (drive - Fx*R)/wheelI*dt`, where `Fx` is taken before rolling drag. A wheel in the air also loses `0.4*om` Nm. Brakes then pull it towards zero with `pedal*brakes[axle]` Nm per wheel. Anti-lock scales that above 3 m/s by `clamp(1 - (1 - abs(om*R)/speed - 0.07)/0.09, 0.1, 1)`. The handbrake puts 3,400 Nm on each rear wheel. With no pedal pressed below 0.4 m/s, hold every wheel with 700 Nm.

**Twist on the frame:** drive torque minus brake torque lifts the nose. Under hard gas the prop shaft also twists each live axle one way and the frame the other, by `clamp(0.8*axle torque/final, -4000, 4000)` Nm.

### Changing range

4L engages only below `lowBelow` m/s and takes `lowTime` seconds, with no drive meanwhile. If the truck is faster, refuse and say why. 2H to 4H works up to 27 m/s and takes 0.15 s.

### Pedals and helpers

- The gas pedal opens at 3.4 per second and closes at 6. The brake presses at 5 and releases at 9.
- Holding the brake at a standstill selects reverse, and gas then selects forward again.
- Air drag is `0.62*cda*v^2`. In a ford add `260*min(v, 9)*v`.
- **Crawl control** (4L only) holds 0.45, 0.80 or 1.30 m/s by itself. Any gas overrides it and the brake switches it off. Drive it from a smoothed acceleration, not from speed error alone, or it surges on hills.

```js
e = want - v;  accel follows dv/dt at 5 per second
push = clamp(0.9*e, -0.7, 0.45) - 0.9*accel
ease = clamp((1.05 - axle strain)*4, 0.1, 1)
cc = clamp(cc + push*dt*(e > 0 ? 0.7 : 1), 0, 0.9) * (ease < 1 ? 1 - 1.8*dt : 1)
gas = clamp(cc + 0.16*e - 0.12*accel, 0, 0.9)*ease;   brake = clamp((-e - 0.15)*1.1, 0, 0.7)
```

### Axle strain and damage

```js
twist = max(abs(drive left), abs(drive right)) / shaft
blow  = max(sum of upward tyre forces / blowLimit, hardest wheel load / (0.66*blowLimit))
smooth twist at 12 per second and blow at 30 per second;  strain = the larger one
if (strain > 1) health -= ((strain - 1)*(blow is larger ? 7 : 1.1) + 0.05) * dt      // trail only
```

`shaft` and `blow` in the truck data are the limits. The gauge jumps up at once and falls at 1.6 per second. At zero health the axle snaps and drives nothing until the truck is towed. Axles do not wear in the race.

### Bodywork and loose things

- Give each truck a side outline from its `hull` points and test it against `ground` at both sides. The 3D game leaves this to Jolt. For 2D, start with a contact spring of 400,000 N/m, 12,000 Ns/m of damping and friction 0.3, then tune. These three numbers are new for 2D and untested.
- Hitting something faster than 1.3 m/s is a “hit”. Sitting on the belly must take weight off the tyres.
- Loose rocks (radius 0.09 to 0.20 m, 2,600 kg/m³) and branches (650 kg/m³) lie on the obstacles and move when a tyre pushes them. The rock gets back 60% of the force the tyre feels.

## The four trucks

Every number the simulation needs is in Truck data (JSON). This table is for orientation.

|  | Ridge | Atlas | Mesa | Clay |
| --- | --- | --- | --- | --- |
| What it is | Stock double-cab pickup | Full-size wagon on portal boxes | Mid-size wagon, solid axles both ends | Old-school wagon |
| Numbers based on | Toyota Tacoma 2024 | Land Cruiser 300, then built | 4Runner 5th gen, then built | Invented |
| Engine | 278 hp, 430 Nm, 2.4 turbo | 409 hp, 650 Nm, 3.5 twin turbo | 270 hp, 377 Nm, 4.0 V6 | 170 hp, 368 Nm |
| Gears | 8 | 10 | 5 | 5 |
| Drive | 2H, 4H, 4L | Full-time 4H, 4L | 2H, 4H, 4L | 4H, 4L |
| Front axle | Independent | Independent | Live | Live |
| Locks | Rear, in 4L | Centre; rear, then front in 4L | Rear, then front | Both at once, in 4L |
| Tyres | 31.7 in | 37 in | 40 in | 36 in |
| Weight with driver | 2,184 kg | 2,905 kg | 2,797 kg | 2,150 kg |

The names and shapes are our own. **Never use a car maker’s name, badge or body copy in the game.** The real models are named here only to explain where the numbers come from.

Power, gears, weights, sizes and tyre data are published or come from builders. Damping, balance heights, axle limits and grip on clay and mud are estimates, chosen so the trucks behave like road-tested ones.

## Courses

Both courses are finished code in Course code (JS). `ground(s, l)` gives the height at any point: s runs along the road, l across it. The left wheels use a negative l and the right wheels a positive one, so the two sides meet different ground.

The same file gives `wet(s)`, `grip(s)`, `stone(s, l)`, the water level of each ford, and the start and finish.

### Trail: 1,278 m, slow

*Chart: Eleven obstacles in 1.2 km, one about every 100 m (Sampled every 13 m from base(s) in the course code)*

Height of the trail along its length. Heights are drawn 20 times larger than lengths.

| Obstacle | Middle | Calm speed | Range on the sign | What it asks for |
| --- | --: | --: | --- | --- |
| Climb | 112 m | 16 km/h | 4H | Steady gas on loose clay |
| Ruts | 214 m | 6 km/h | 4L | Holes under opposite wheels: lock the axles |
| Logs | 306 m | 4 km/h | 4L | Three trunks, one axle at a time |
| Rocks | 396 m | 5 km/h | 4L | Lower tyre pressure and a careful line |
| Bog | 498 m | 22 km/h | 4H | Momentum, because too slow means stuck |
| Steps | 598 m | 3 km/h | 4L | Three rock ledges of 32, 40 and 46 cm |
| Side slope | 700 m | 9 km/h | 4H | Right side higher by 40 cm per metre |
| Ford | 800 m | 8 km/h | 4L | 62 cm of water over loose stones |
| Boulders | 902 m | 3 km/h | 4L | Place each tyre |
| Ditch | 1,004 m | 4 km/h | 4L | Crosses at an angle and lifts a wheel |
| Drop | 1,106 m | 6 km/h | 4L | Let low range hold you back |

### Race: 2,478 m, fast

The race uses gentler versions, in this order: mud, jump, ruts, stream, rocks, mud, climb, jump, mud, ruts, stream, rocks, jump, mud. Any truck can finish it in 4H.

### Picking a line

The player moves the truck sideways by up to 1.2 m, at most 0.5 m/s, and only while it rolls. Add this offset to each wheel’s l. It decides which rocks and ruts the tyres meet. The bumper view shows the ground across the road at the front axle, with both tyres on it, so the choice can be seen.

## Controls, rules, picture and sound

### Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Gas | Up or W; Shift for full | Right pedal, higher is harder |
| Brake, then reverse | Down or S | Left pedal, higher is harder |
| Move left or right on the road | Left/Right or A/D | Two arrows above the brake |
| Handbrake | Space | None |
| 2H, 4H, 4L | 1, 2, 3 | One button per range |
| Locks, one step at a time | L | Locks |
| Tyre pressure, standing still only | T | Tyres |
| Crawl control, 4L only | X | Crawl |
| Gear down, gear up | Q, E | Two buttons |
| Automatic or manual | G | D button |
| View | C | View |
| Winch | R | Appears when stuck |
| Pause, sound | P, M | Two icons |

Without Shift, the keyboard gives 70% gas in high range on the trail and 42% in low range. In the race it gives 100%.

Locks step through open, rear, then all in low range, using the truck’s own list. Atlas in high range switches only its centre. Tyres step through road, middle, trail and floor pressure.

### Trail rules

- No countdown and no time limit. An obstacle counts once the rear wheels are clear of it.
- **Three stars:** no tow and both axles at 75% or better. **Two:** at most two tows and both at 40% or better. **One:** reach the end.
- The winch button appears after 2.2 seconds stuck, or when an axle snaps. It puts the truck 9 m before the obstacle with both axles repaired, and counts as a tow.
- Stuck means slower than 0.12 m/s while a pedal is pressed.
- A sign names the next obstacle, gives a short hint and shows the range it needs. It turns red when the selected range is not enough.

### Race rules

- Three-second countdown, checkpoints at 501, 978, 1,454 and 1,931 m, finish at 2,408 m.
- Medal times per truck are in `medals2D`. Show the gap to the best run at each checkpoint.
- After 2.2 seconds stuck, a button puts the truck back on the road. It costs only time.

Leaving the page pauses either course. Keep the best result per course and truck in the browser, and keep working if storage is blocked.

### On the screen

- **Axle gauge, the main dial:** one needle for front and one for rear. It says Go, then Easy above 72%, then Stop above 95%. Both axles’ health is shown under it in percent.
- **Rev counter** with gear, range, speed (one decimal below 9.5 km/h) and tyre pressure.
- **Rear view,** a small picture of both axles from behind, tilting live, with the lean angle.
- Gearbox oil temperature, only above 112 °C.
- A strip of the whole course with the truck, obstacles or checkpoints, and which ones cost axle health.
- Buttons at least 44 px, text at least 13 px, nothing overlapping. Check 390×844, 844×390, 667×375, 768×1024, 1280×720 and 1920×1080.

### Camera

- **Side view, the default:** follows the truck and looks ahead with speed, from about 9 m of road at a crawl to 45 m at 100 km/h.
- **Wheel view:** close on the axles, to see tyres bulge and springs move.
- **Bumper view:** the side view plus a slice of the road under the front axle, for choosing a line.

### Picture

- Draw wheels, springs, axles, body and ground from the simulation, at the same scale. A tyre flattens by exactly its `pen`.
- Both sides show: the right wheels are nearest and drawn in full, the left wheels are darker behind the body, each at its own height.
- Ground is a filled outline of `ground(s, l)` along the near wheels’ line, with the far line behind it. Ruts, rocks, trunks, water and prints appear where the tyres feel them.
- Red clay, wet mud that shines, moss on rock, green jungle in four to six layers at different depths, late sun and light haze.
- Dust on dry clay, thrown mud, splashes and a bow wave in fords, tracks that stay, dirt that builds up on the body.
- Truck drawings keep the real wheelbase, tyre size and ride height from the data. Portal boxes on Atlas and solid axles on Mesa must be visible.

### Sound, all made in code

- **Engine:** two sawtooth waves and a square wave through a low-pass filter. Base note in Hz: `22 + rpm/60*firing*0.5`. Gas and revs open the filter.
- **Turbo:** a thin whistle at `1500 + 4200*boost + 0.3*rpm` Hz and a hiss when the gas is released.
- **Ground:** filtered noise that grows with speed, tyre slip and belly scraping. Lower in mud, higher in water.
- **Axles:** a creak above 82% strain and a loud crack when one snaps.
- Range clunk, gear click, refused gear, air in and out of tyres, knocks, landings, splashes, birds and insects.
- Start sound only after the first tap or key.

## Tests and targets

Write each test as a user story: “a player who rushes the steps damages an axle”. The physics runs without a screen, so most tests need no browser.

The road-test and course times below were measured with the 3D game’s physics. The course runs used the 2D course code on a straight road, with the driver from Test driver (JS).

### Against road tests

Dry asphalt, flat, road pressure, one person aboard. Hold gas and brake together for 1.2 s, release the brake, and start the clock after the first 0.305 m.

| Truck | 0 to 60 mph | Quarter mile | 70 to 0 mph | Published road test |
| --- | --: | --: | --: | --- |
| Ridge | 6.93 s | 15.28 s at 93 mph | 172 ft | 7.0 s, 15.3 s at 91, 171 ft |
| Mesa, factory | 7.92 s | 16.08 s at 88 mph | 183 ft | 7.5 to 7.7 s, 15.9 to 16.0 s at 88 to 89, 183 to 194 ft |
| Atlas, factory | 6.09 s | 14.64 s at 97 mph | 178 ft | Same engine in a sister model: 6.1 to 6.9 s, 14.5 s at 96 |
| Atlas | 6.79 s | 15.27 s at 92 mph | 195 ft | None |
| Mesa | 9.77 s | 17.39 s at 80 mph | 201 ft | None |
| Clay | 9.73 s | 17.26 s at 78 mph | 208 ft | None |

Allow 0.5 s on the sprint, 0.4 s on the quarter mile and 8% on braking.

### Physics checks

| Check | Target |
| --- | --- |
| Standing still | Tyre loads add up to the truck’s weight within 1%, level, no shaking |
| Mesa’s share of weight on the front axle | 54.3%, within 0.6 points |
| Mesa from 30 to 10 psi | Sits 31 mm lower |
| Coasting in a dish-shaped valley with no pedals | Total energy never grows by more than 2% |
| Tilting sideways with tyres that cannot slide | Tips at 47° Ridge, 42° Atlas, 39° Mesa, 49° Clay, within 2° |
| Block under two opposite wheels, height when one lifts | 0.34 m Ridge, 0.48 Atlas, 0.83 Mesa, 0.59 Clay |
| Sideways slide on rock, Ridge | 43.6° at 35 psi, 46.8° at 12 psi |
| Mesa through the bog | Ruts 0.10 m deep at 30 psi, 0.07 m at 10 psi |
| Left wheels on ice, 9° slope, Mesa in 4L | Open axles gain about 3 m; rear lock climbs at least 9 m |
| Left wheels on ice, 19° slope | Rear lock stops at about 5 m; both locks climb at least 8 m |
| Crawl control, middle setting, 20° up and down | Stays between 0.4 and 1.5 m/s |
| Speed in every gear | Matches the ratios within 2% |
| Same inputs twice | Same result, to the millimetre |
| Random buttons for three minutes, every truck | No NaN, no truck through the ground |

### Course checks

| Check | Target |
| --- | --- |
| Trail, driver at skill 1 and 0.95 | All four finish with no tow and both axles above 95% |
| Trail time at skill 1 | Ridge 491 s, Atlas 425, Mesa 418, Clay 395, within 15% |
| Race time at skill 1 | Ridge 193 s, Atlas 207, Mesa 215, Clay 182, within 8% |
| Ridge in 2H | Cannot pass the climb, ruts, logs, bog, steps, boulders, ditch or drop |
| Ridge in 4H | Cannot pass the ruts or the ditch |
| Ridge at a crawl in 4L | Logs, rocks and steps cost the axles nothing |
| Ridge flat out in 4H | The steps cost an axle at least 10%, the logs at least 5% |

The medal times are a suggestion based on these race times. Adjust them after real players have driven.

### In the browser

- Start, drive, change range, lock, pause, resume and finish work by keyboard and by touch, on all six screen sizes.
- 60 frames per second on a mid-range phone, with physics under 3 ms per frame.
- No console errors, and a failed load shows a message with a retry button.

## Build order, project rules and limits

### Build order

Each step is one issue, one branch and one pull request. Start the next only when the tests named here pass.

1. **Ground:** course code, prints, and the height check from the course tab.
2. **Truck at rest:** frame, axles, springs, tyre stiffness. Weight, balance, pressure and energy checks.
3. **Driving:** tyre grip, engine, gearbox, brakes. The road tests and speed in every gear.
4. **Off-road:** ranges, locks, sinking, strain and damage, crawl control, belly contact. The ice, block, tilt and bog checks.
5. **Whole courses:** the test driver finishes both with all four trucks, and 2H and 4H fail where they should.
6. **Playable:** controls, camera, gauges, rules, saving, with plain shapes for art.
7. **Picture and sound.**
8. **Phone pass:** speed, layout and touch on all six screen sizes.

### Files

| File | Holds |
| --- | --- |
| `src/data/trucks.json` | Every truck number, nothing else |
| `src/sim/course2d.js` | The course code, unchanged |
| `src/sim/truck.ts` | Forces, drivetrain, damage |
| `src/sim/game.ts` | Rules, stars, medals, winch |
| `src/view/` | Drawing, camera, gauges, sound, input |
| `tests/` | Physics, courses, browser, and `driver2d.js` |

### Project rules

- `src/sim` never imports from `src/view` or touches the page, so it runs in Node.
- `AGENTS.md` holds these rules, with `CLAUDE.md` pointing to it.
- Use a separate agent for each issue, for review, for testing afterwards and for issue comments.
- CI is a hard gate: nothing merges to `main` with a failing check, and no check is weakened to get through.
- A new behaviour comes with a user-story test.
- Keep a record of where each number came from: published, measured or estimated.
- Only our own or CC0 art and sound. No car maker’s names, badges or body copies.
- What the player sees is what the tyres feel. Change `ground`, never only the picture.

### Known limits

- **Estimates:** grip on clay, mud and wet rock, how deep tyres sink, axle strength, damping and balance heights. Tune these first if something feels wrong.
- **New in 2D and not yet proven:** the line control, the belly contact numbers and the medal times.
- The targets come from the 3D game’s physics on a straight road. A 2D solver written from this spec should land close, but the time limits may need small changes. Explain any change in the pull request.
- A side view cannot show steering, oversteer or sliding round bends. That part of the 3D game is left out on purpose.

