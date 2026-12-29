# What the specification left open, and what was chosen

## Step 1: ground
- `course2d.js` ends with a CommonJS export. The build adds a modern export while loading it, so the file itself stays unchanged. `npm run check` compares its fingerprint.
- Bedded rocks are looked up by place instead of one by one. A test proves the height is identical everywhere.
- The lip beside a rut rises at 60% of the speed the rut sinks, as in the 3D game.
