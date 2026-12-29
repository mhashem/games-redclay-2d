# Red Clay Run 2D

A side-view off-road simulator for phone and desktop. Crawl one of four trucks through the jungle, over dunes, across a frozen pass or up a red canyon with the right range, locks and tyre pressure, or race 2.4 km of red dirt against the clock.

    npm ci
    npm run dev          # play it at the address it prints
    npm test             # physics, courses and rules, no browser needed
    npm run build        # the finished game, in dist/
    npm run test:ui      # plays it in a browser on six screen sizes (after a build)

| | Keyboard | Touch |
| --- | --- | --- |
| Gas, brake and reverse | Up/W (Shift for full), Down/S | Two pedals, higher is harder |
| Line across the road | Left/Right, A/D | Two arrows |
| 2H, 4H, 4L | 1, 2, 3 | Buttons |
| Locks, tyres, crawl control | L, T, X | Buttons |
| Gears, automatic or manual | Q, E, G | Buttons |
| View, winch, pause, sound | C, R, P, M | Buttons |

The specification is in `docs/SPEC.md`, what it left open in `docs/DECISIONS.md`, the working rules in `AGENTS.md`.
