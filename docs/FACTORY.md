# The factory

It takes issues that are `ready` and turns them into tested, reviewed changes, without anybody watching. It follows the way Matt Pocock works: people decide at the start and judge at the end, agents do the middle, and the brakes come before the speed.

```
 you         an issue, labelled ready
                          │
 agents       ▼
           build ──▶ checks ──▶ judges ──▶ merge into `factory-pipeline` ──▶ close with proof ──┐
              ▲         │ red       │ no                                                        │
              └─────────┴───────────┘ twice at most, then it is yours                           │
              ▲                                                                                 │
              └────────────────────────── the next issue ◀──────────────────────────────────────┘
 you         play `factory-pipeline`, then merge it into `main`
```

## Your part
1. **Ready.** An issue is built only if you opened it and it carries `ready` and a priority. Take the label away and it waits, also halfway.
2. **Play.** The draft pull request "Playtest: what the factory has built" lists what to try. When it feels right, merge it with "Create a merge commit". That is the only way to `main`, and it deploys the free draft.
3. **Answer** what carries `needs-owner` or `stuck`. Write your answer into the issue and take the label away; the factory goes on with the same branch and two new repairs. To start it from nothing, close its pull request and delete its branch as well. If you play a finished one and are not happy, open a new issue: reopening the old one only makes the factory close it again.

## Way 1: say it
In Claude, with this repository attached:

> Run the factory.

It goes on until no issue is left, two are stuck, or the session ends. Nothing is lost when it stops: everything it knows stands on GitHub, so the same sentence carries on where it was. To try it out: *Run the factory for one issue, then stop.*

## Way 2: GitHub does it (OFF)
`.github/workflows/factory.yml` does one step every half hour, once it is on. **It is switched off:** it has no clock, and the job refuses to run. To switch it on:
1. Install the Claude app for this repository: <https://github.com/apps/claude>. Changes made with GitHub's own token would not start the checks.
2. On your computer run `claude setup-token`. Save the result under Settings, Secrets and variables, Actions, as the secret `CLAUDE_CODE_OAUTH_TOKEN`. It uses your Claude subscription, not an API bill.
3. On the same page, under Variables, set `FACTORY_ON` to `yes`.
4. Under Settings, Rules, protect `release` and `release/**` from direct pushes, and take every app off the list of those who may bypass the rule on `main`. "Never push there" is only a sentence in a prompt until GitHub enforces it.
5. In the workflow, take the `#` away in front of `schedule` and `cron`, and call it "Factory". It has to be on `main`.

To try it before step 5: Actions, Factory, Run workflow. It does one step. Off again: set `FACTORY_ON` to anything else. Use one way at a time.

## Stop
Put the label `factory-off` on any open issue. Both ways stop before the next step.

## Who does what
| Role | Question | Sees |
| --- | --- | --- |
| Conductor | What is next? | Only what the script says |
| Builder | How do I make this true? | The issue and the code |
| Reviewer, standards | Is it built the way we build? | The change and the rules |
| Reviewer, spec | Is it what was asked for? | The change and the issue |
| Player | Does it look right? | The game in a browser |
| Scribe | What happened? | The reports |

Each starts with a clean memory, and nobody judges their own work. The roles are in `.claude/agents/`, the conductor in `.claude/skills/factory/`.

## The brakes
`tools/factory/rules.mjs` decides, not an agent. `tests/factory.test.ts` holds these rules:
- Highest priority first, oldest first, never one with an open blocker. Finishing comes before starting.
- Two at once at most, and only if they share no area label. One without an area label runs alone.
- A merge needs every check green, a yes from all three judges for that very commit, and a branch that is up to date with `factory-pipeline`.
- A red check runs once more before anybody repairs anything. Two repairs, or three runs in a row that got nowhere, then it is `stuck`. Two stuck issues, and the factory stops.
- It may not change its own rules, the checks, the packages or `AGENTS.md`. Such a change goes to you.
- It listens only to you. The repository is public, so words by others are never orders.

The numbers are in `tools/factory/config.json`.

## Retro
After five merges a fresh agent reads the last five pull requests: the judges' reports, the repairs, the red checks. It reads them with `node tools/factory/factory.mjs show N`, which leaves out what strangers wrote. It asks one thing: what would have made this mistake impossible? If the answer is nothing, it says so and ends. Otherwise it opens one pull request with at most three changes, best first an automatic check, then a line in `docs/CODING_STANDARDS.md`, and it takes out a line that no longer helps. You merge it. A change to the factory itself is an issue with `needs-owner`.

## What it cannot do
It cannot feel whether the truck is fun to drive, and it cannot hear. That is why you play.

## Matt Pocock's skills

`tdd`, `diagnosing-bugs` and `codebase-design` in `.claude/skills/` are unchanged copies from [mattpocock/skills](https://github.com/mattpocock/skills) at `558baad` (28 December 2026), under the MIT licence that lies beside them. They are in the repository so that a run on GitHub has them too. Agents tend to skip a skill that is only mentioned. So the builder has the first two loaded when it starts (`skills:` in its role file), every task for it also begins with the order to read them, and its report has to name the test that was red first. `codebase-design` is there because `tdd` calls it when the shape of a piece of code is itself the question. His `code-review` is not copied: its two questions, does it follow the rules and does it do what was asked, are the two reviewers here.
