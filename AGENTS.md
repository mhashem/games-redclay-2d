# Working on Red Clay Run 2D

Read `docs/SPEC.md` first. It is the specification; `docs/DECISIONS.md` lists what it left open and what was chosen.

## How to work
- **Before you open, write, label, pick up or close an issue, read `docs/ISSUES.md`.** It fixes the structure of every issue and the way we work through them.
- One issue, one branch and one pull request per step or change. Keep to the build order in the specification.
- Use a separate agent for each issue, another for the review, another for testing after it, and another for issue comments, so each starts with a clean context.
- CI is a hard gate: nothing merges to `main` with a failing check. Never weaken a check or a target to get through. If a target looks wrong, show the measurement and explain it in the pull request.
- Every line of `src/sim` and `src/view` runs in a test: `npm run cover` and `npm run cover:ui` hold that, and CI asks for it.
- **"Run the factory"** means the skill in `.claude/skills/factory/`: it works through the `ready` issues by itself and merges into `assembly`, never into `main`. `docs/FACTORY.md` explains it. Do not start it unless the owner says so.
- `docs/SANITY.md`: whole games before a release. They run on a pull request into `release` or `release/...`, or by hand, never on ordinary pull requests.
- `docs/DEPLOY.md`: `main` deploys a free draft, a release branch deploys the live site and costs credits.
- **Nothing goes to Netlify unless the owner asks for it in so many words.** That means no merge or push to a release branch (the live site, costs credits), and none to `main` either, since that deploys a draft. No pull request into a release branch either: Netlify builds a preview of it. Finish the work on its branch, get every check green, report, then wait. One yes is one deploy.
- A new behaviour comes with a test written as a user story: "a player who rushes the steps damages an axle".

## Rules of the code
- The physics is Rust, in `core/`, and runs as WebAssembly. Everything that happens 240 times a second belongs there; courses, rules, screens and drawing stay in TypeScript. `npm run core` builds it, and `dev`, `build`, `check` and `test` do that by themselves. `src/sim/core.gen.ts` is made by it and not kept in git.
- In `core/` take sine, power and the like from `math.rs`, never from `f64` itself: a drive has to repeat to the last bit on every machine. No clock, no chance.
- A new number that the game shall see goes into `core/src/state.rs`; the TypeScript side finds it by its name (`src/sim/core.ts`).
- A truck's data is handed over when the truck is made. Changing `truck.sp` afterwards does not reach the physics.
- `src/sim` never imports from `src/view` and never touches the page, the clock or chance, so it runs in Node and repeats exactly.
- `src/sim/course2d.js`, `src/data/trucks.json` and `tests/driver2d.js` are given. Never edit them; `npm run check` compares them.
- Every truck number comes from `trucks.json` or, for trucks added since, from `src/data/own-trucks.json`. Never copy one into code. New trucks go to the end of the list: players' saved choices count from the front.
- Real measurements and gears may be used; the drawing and the name of a truck are our own.
- The truck's physics is our own, 240 slices per second. No physics engine for the truck.
- It is a real 2D game: one line of ground, two wheels, no sideways lean. The four-wheel truck stays for the physics targets of the specification; the game uses `new Ground(name)` and `truck.planar`, those tests use `Wide` in `tests/wide.ts`.
- What the player sees is what the tyres feel. Change the ground, never only the picture.
- `docs/NUMBERS.md` says for each number whether it is published, measured or estimated.
- The look is drawn, in flat colours with a dark line: `tools/art/vehicles`, `fleet` and `lands` hold the drawings, `npm run art` turns them into `public/art`. Never edit those pictures by hand.
- Only our own, the owner's or CC0 art and sound. No car maker's names, badges or body copies.

## Where things are
| Place | Holds |
| --- | --- |
| `core/src/truck.rs` | Forces, drivetrain, damage |
| `core/src/soil.rs` | Soft ground: how deep a tyre sinks, what holds it back, how much push the soil takes |
| `core/src/ground.rs` | The ground as the tyres feel it, and the ruts they press into it |
| `core/src/loose.rs` | Loose stones and branches |
| `core/src/web.rs` | What the browser may call |
| `src/sim/core.ts` | Loads the physics, reads and writes its numbers |
| `src/sim/ground.ts` | The course as one line, handed over to the physics |
| `src/sim/lands.ts` | Desert, frozen pass and canyon |
| `src/sim/soil.ts` | The soils and their numbers |
| `src/sim/truck.ts` | The truck as the game sees it: its data, switches, events |
| `src/sim/game.ts` | Rules, stars, medals, winch |
| `src/view/themes.ts`, `backdrop.ts`, `terrain.ts` | How each land looks: its layers, and the ground along the line that the tyres feel |
| `src/view/rig.ts`, `painted.ts` | The vehicle: body, wheels, axles and springs that follow the simulation |
| `src/view/mud.ts` | Mud on the truck: how it is thrown, sticks and washes off |
| `src/view/dust.ts` | Dust behind the wheels: what raises it, how it spreads, drifts and thins |
| `src/view/surfaces.ts`, `lumps.ts` | What lies under a tyre and what comes of it; the lumps, crumbs and chips that fly off |
| `android/`, `docs/ANDROID.md` | The Android app around the game |
| `src/view/phone.ts` | The only file that talks to the phone |
| `src/view/feel.ts` | What the hands feel: when the phone shakes, how long, how hard |
| `src/view/pace.ts` | Fewer dots when a phone cannot keep up or gets hot |
| `src/view/start.ts` | Runs first, loads the game, says so when it cannot |
| `src/view/` | Drawing, camera, gauges, sound, input |
| `tests/player.ts` | A careful player for the game as it is played |
| `tools/factory/` | What the factory does next, and what it may not do |
| `tests/` | Physics, courses and browser tests |

## Before a pull request
`npm run ci`. After a change in `core/`, also `npm run test:core`, `cargo fmt` and `cargo clippy --release --all-targets -- -D warnings`. After a change to the picture or the controls, also `npm run test:ui`, and look at the pictures in `test-results/`.
