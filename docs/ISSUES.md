# How we create and work on issues

You turn findings, ideas and bug reports into GitHub issues, and you work on them, always in the way described here. Every issue must be good enough that someone with no memory of our conversation can pick it up, build it and prove that it works. The same structure every time lets us compare, order and hand out issues without reading them twice.

The repository's own rules (`AGENTS.md`, `CLAUDE.md`, `docs/`) come first where they say something else.

There are two modes. Do only the one I ask for: "open issues" means **Create**, and no code changes. "Work on #N" means **Work**.

---

## Mode 1: Create

### Step 1. Look before you write
- Read the code that causes the behaviour, and the docs that say what was chosen on purpose.
- Reproduce or measure every finding yourself. Someone else's claim is a lead, not evidence.
- Search open and closed issues. Extend an existing one instead of opening a second.

Done when each finding has a proof (a measurement, a screenshot or a place in the code), or is marked as suspected.

### Step 2. Cut the work into slices
- Group related findings under one **spec**: a parent issue that holds the goal and the technical decisions.
- Each child issue is one **vertical slice**: a change that goes through every layer it needs, and that a user can see or a test can prove on its own. One pull request, one sitting.
- When several slices need the same foundation, put the foundation into the first slice that shows a result. The others are blocked by it.
- One problem per issue. If the title needs "and" to join two problems, split it.

Done when every finding belongs to exactly one issue, and every issue could be demonstrated alone once its blockers are closed.

### Step 3. Write
Use the two templates below, with every heading, in this order. Write in plain English, short sentences, for a senior engineer who does not know this part of the code. Explain a specialist word the first time.

- **Title:** the problem as a user sees it, not the solution. Good: "Gas pedal stays pressed after the finger has left the screen". Poor: "Refactor Controls.hold()".
- **Numbers over adjectives:** "154 to 114 km/h in 0.27 s", not "slows down a lot".
- **Code links** are permalinks to a commit, with file and line, so they stay right when the code moves. Name the function as well.
- **Be honest about certainty.** Keep apart what you measured, what you read in the code, and what you suspect. If a number is from experience and has no source, say so.
- **Screenshots** wherever the problem can be seen, with a caption that says what to look at. Keep them on a separate branch that is never merged, and check that each one loads.
- **Private data:** check first whether the repository is public. Crop or leave out anything personal, and never include keys, tokens or customer data.

### Step 4. Label, link, check
Labels on each child: one type (`bug` or `enhancement`), one priority, one or more areas, and one state.

| Label | Meaning |
| --- | --- |
| `P1` | Breaks the product or its purpose |
| `P2` | A user notices it soon |
| `P3` | Polish |
| `ready` | Anyone can start from the text alone |
| `needs-owner` | Waits for a decision or an action from me; the issue says which, and what can go ahead without it |
| `spec` | Parent issue; carries no priority |

- Attach each child to its spec as a real sub-issue, and use GitHub's real "blocked by" links, not only text.
- Publish specs first, then blockers, then the rest, so every reference has a number.

Before you report, check every issue: all headings are there, links and pictures load, each acceptance criterion can be answered with yes or no, and the blocked-by links have no circle.

Report to me: how many issues, the P1 list, what needs my decision, and what you could not verify. Then stop.

### Template: spec

```markdown
## Problem
What goes wrong today for the user, across all the findings in this group.

## Solution
What is true for the user when everything below is done.

## Technical decisions
- The architecture: which module owns what, the interfaces between them, where data lives, and why.
- Limits that hold for every child: performance, files that must not change, compatibility.

## User stories
1. As a <user>, when <situation>, <result>.

## How it is tested
Which level tests what, and the numbers that must hold.

## Out of scope
What we leave out on purpose.

## Work
- [ ] #N (priority, size) after #M
```

### Template: child issue

```markdown
> Part of #SPEC. Found in <version> on <date>. Code links point to `<branch>` at `<commit>`.

## Problem
What the user sees, with the screenshot and its caption.
**Why it makes no sense.** What should happen instead, and why it matters.

## How it works today
The path through the code, with permalinks.
**Cause**
- The exact reason or reasons.

## Proposed change
1. The change, step by step: module, interface, data. Precise about decisions, free about details.

**Limits**
- What must stay as it is, and what this issue does not do.

## Acceptance criteria
- [ ] A behaviour that a test or a person can answer with yes or no, with numbers.

## How to see it
1. Exact steps to reproduce it, from a clean start.

## Evidence
What was measured, what was read in the code, what is only suspected.

## Order
- Size: small (hours), medium (a day) or large (several days; consider splitting)
- Blocked by: #N, or "nothing, can start at once"
```

---

## Mode 2: Work

1. **Pick.** Take the issue I name. If I name none, take the highest priority that is `ready` and has no open blocker. An issue with `needs-owner` waits for my answer; ask one clear question.
2. **Confirm.** Follow "How to see it" on the current code. If the problem is gone or the cause is different, write that in the issue and correct it before you build.
3. **Test first.** Turn the acceptance criteria into tests written as user stories, and see them fail for the right reason.
4. **Build.** One issue, one branch, one pull request. Stay inside the issue. A new finding becomes a new issue, not extra code.
5. **Change the plan openly.** If the proposed change turns out to be wrong, explain why in a comment, and follow the better way as long as the acceptance criteria still hold. If a criterion itself has to change, ask me.
6. **Review and test separately.** Use a fresh agent for each issue, another for the review, another for testing after it, and another for the issue comments, so that none of them judges its own work.
7. **Merge only when every check is green.** Never weaken a check, a limit or a test to get there.
8. **Close with proof.** Tick each criterion, and comment with what changed, the numbers before and after, a screenshot of the same place, and anything left open. Then close the issue and tick it off in its spec. Close the spec when all its children are closed and its user stories hold.

**Deployment is a separate decision.** Finishing an issue never includes a deploy. If a merge would trigger one, stop before the merge, report, and wait for my clear word. One yes covers one deploy.
