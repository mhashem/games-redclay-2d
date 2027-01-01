# The sanity check

Ninety-eight whole games, played in a browser from the title screen to the result card with the same keys, pedals and buttons as anyone. The page's clock is wound faster, so a game of eight minutes takes about one. One picture in 900 is really drawn, or it would take hours: how smoothly it runs is not measured here.

**When it runs**
- When a pull request wants to merge into `release` or a `release/...` branch, such as `main` into `release/1.0`. A direct push to a release branch does not start it, so releases go through a pull request.
- By hand: GitHub, Actions, "Sanity check", "Run workflow", with the flags below.
- Never on ordinary pull requests and never on a merge to `main`.

**Who plays**
| Player | What it does | What must come out |
| --- | --- | --- |
| `careful` | Lets air out, takes the range on the sign, drives calmly | Three stars without the winch; a medal in the race |
| `learner` | Reacts late, changes range when the sign turns red, follows the advice after a winch | Finishes with at most 8 tows |
| `rush` | Never lifts the foot, winches at once | Finishes |
| `fiddler` | A learner who also presses every button on the way | Finishes, nothing breaks |

**What is watched in every game:** every button and pedal the player uses can really be reached at its place, no error on the page, no empty picture, no broken number, the truck stays on the screen and above the ground, never leans, nobody waits more than 25 seconds for the winch, the result is still there after a reload.

**Flags** (all optional, several values with spaces)
| Flag | Values |
| --- | --- |
| `SANITY_COURSES` | `trail desert snow canyon race` |
| `SANITY_TRUCKS` | `ridge atlas mesa clay clash clashcage rockspider gravelfox sandhopper ranchhand bigrumble dustchaser irongoat` |
| `SANITY_STYLES` | `careful learner rush fiddler` |
| `SANITY_SCREENS` | `phone in-app-phone upright tablet laptop desktop` |
| `SANITY_FULL=1` | Every player drives every truck on every course: 260 games |

On your own computer: `SANITY_COURSES=snow SANITY_TRUCKS="ridge clay" npm run sanity`. Pictures land in `test-results/sanity/`.
