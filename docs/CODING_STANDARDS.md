# Coding standards

What the reviewer looks for and no tool can check. The builder is not asked to read it: a reviewer has more room for rules. The firm rules of the code are in `AGENTS.md`; this page does not repeat them.

A line comes in when a review found the same thing twice. Whatever a linter, a type or a test could catch becomes that instead, and leaves this page. A line that changes nothing goes.

- A comment says why, never what. One that excuses a detour is a sign that the detour should go.
- A number in the code has a name or a source. A guess says that it is one.
- One place decides, everybody else asks it. Two places that work out the same answer will differ one day.
- A test tells a player's story and would fail if the change were taken out.
