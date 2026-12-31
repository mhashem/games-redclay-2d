# Working on Red Clay Run 2D

Read `docs/SPEC.md` first. It is the specification; `docs/DECISIONS.md` lists what it left open and what was chosen.

## How to work
- One issue, one branch and one pull request per step or change. Keep to the build order in the specification.
- Use a separate agent for each issue, another for the review, another for testing after it, and another for issue comments, so each starts with a clean context.
- CI is a hard gate: nothing merges to `main` with a failing check. Never weaken a check or a target to get through. If a target looks wrong, show the measurement and explain it in the pull request.
- Every line of `src/sim` and `src/view` runs in a test: `npm run cover` and `npm run cover:ui` hold that, and CI asks for it.
- `docs/SANITY.md`: whole games before a release. They run on a pull request into `release` or `release/...`, or by hand, never on ordinary pull requests.
- `docs/DEPLOY.md`: `main` deploys a free draft, a release branch deploys the live site and costs credits.
- **Nothing goes to Netlify unless the owner asks for it in so many words.** That means no merge or push to a release branch (the live site, costs credits), and none to `main` either, since that deploys a draft. No pull request into a release branch either: Netlify builds a preview of it. Finish the work on its branch, get every check green, report, then wait. One yes is one deploy.
- A new behaviour comes with a test written as a user story: "a player who rushes the steps damages an axle".

## Rules of the code
- `src/sim` never imports from `src/view` and never touches the page, the clock or chance, so it runs in Node and repeats exactly.
- `src/sim/course2d.js`, `src/data/trucks.json` and `tests/driver2d.js` are given. Never edit them; `npm run check` compares them.
- Every truck number comes from `trucks.json` or, for trucks added since, from `src/data/own-trucks.json`. Never copy one into code. New trucks go to the end of the list: players' saved choices count from the front.
- Real measurements and gears may be used; the drawing and the name of a truck are our own.
- The truck's physics is our own, 240 slices per second. No physics engine for the truck.
- It is a real 2D game: one line of ground, two wheels, no sideways lean. The four-wheel truck and `new Ground(name)` stay for the physics targets of the specification; the game uses `new Ground(name, true)` and `truck.planar`.
- What the player sees is what the tyres feel. Change the ground, never only the picture.
- `docs/NUMBERS.md` says for each number whether it is published, measured or estimated.
- Only our own or CC0 art and sound. No car maker's names, badges or body copies.

## Where things are
| Place | Holds |
| --- | --- |
| `src/sim/ground.ts` | The course plus the ruts tyres press into it |
| `src/sim/lands.ts` | Desert, frozen pass and canyon |
| `src/sim/soil.ts` | Soft ground: how deep a tyre sinks, what holds it back, how much push the soil takes |
| `src/sim/truck.ts` | Forces, drivetrain, damage |
| `src/sim/game.ts` | Rules, stars, medals, winch |
| `src/view/themes.ts` | How each land looks |
| `src/view/mud.ts` | Mud on the truck: how it is thrown, sticks and washes off |
| `src/view/dust.ts` | Dust behind the wheels: what raises it, how it spreads, drifts and thins |
| `src/view/` | Drawing, camera, gauges, sound, input |
| `tests/player.ts` | A careful player for the game as it is played |
| `tests/` | Physics, courses and browser tests |

## Before a pull request
`npm run ci`. After a change to the picture or the controls, also `npm run test:ui`, and look at the pictures in `test-results/`.
