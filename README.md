<p align="center"><img src="store/logo-480.png" width="260" alt="Red Clay Run logo: a green 4x4 climbing red rock"></p>

# Red Clay Run 2D

A side-view off-road simulator for phone and desktop. Crawl one of thirteen vehicles, from a pickup to a monster truck, through the jungle, over dunes, across a frozen pass or up a red canyon with the right range, speed and tyre pressure, or race 2.4 km of red dirt against the clock.

    npm ci               # needs Node 22 and Rust (https://rustup.rs); rust-toolchain.toml says which version
    npm run dev          # play it at the address it prints
    npm test             # physics, courses and rules, no browser needed
    npm run build        # the finished game, in dist/
    npm run test:core    # records drives and replays them as an ordinary program: the same to the last bit
    npm run cover        # the tests without the longest ones, and whether every line of the simulation ran
    npm run sanity       # ninety-eight whole games before a release, see docs/SANITY.md
    npm run test:ui      # plays it in a browser on seven screen sizes (after a build)

| | Keyboard | Touch |
| --- | --- | --- |
| Gas, brake and reverse | Up/W (Shift for full), Down/S | Two pedals, higher is harder |
| 2H, 4H, 4L | 1, 2, 3 | Lever |
| Tyres, crawl control, centre lock (Atlas) | T, X, L | Switches |
| Gears, automatic or manual | Q, E, G | Lever |
| View, winch, pause, sound | C, R, P, M | Buttons |

The specification is in `docs/SPEC.md`, what it left open in `docs/DECISIONS.md`, the working rules in `AGENTS.md`.
