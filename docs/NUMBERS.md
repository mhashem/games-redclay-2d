# Where the numbers come from

**Published** (makers, builders, road tests): power, torque peaks, gear ratios, wheelbase, track, weight, tyre sizes, low-range ratio, lockers.
**Published formula:** tyre stiffness from size and pressure (Rhyne, 2005).
**Measured with the 3D game's physics:** the targets for road tests, physics checks and course times.
**Estimated:** damping, balance heights, resistance to turning, axle limits, grip on clay, mud and rock, how far tyres sink, shape of the torque curve between published points.

Truck numbers live in `src/data/trucks.json`; `docs/TRUCK-FIELDS.md` explains each field.

**Axle housings** (`src/data/housings.json`): estimated, taken from the 3D game's `web/vehicles.js`.
**Belly contact:** 400,000 N/m, 12,000 Ns/m and friction 0.3 from the specification; friction 0.2 in mud tuned here.
**Flat ground of the game** (`ALONG` in `src/sim/ground.ts`, steepness limits, stone heights): our own estimates, tuned until `tests/player.ts` finished every course in all four trucks without the winch and rushing still cost axle health.
**Mud** (how much sticks, dries and washes off): our own estimates, for the picture only.
