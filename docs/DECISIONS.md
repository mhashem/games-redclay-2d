# What the specification left open, and what was chosen

## Step 1: ground
- `course2d.js` ends with a CommonJS export. The build adds a modern export while loading it, so the file itself stays unchanged. `npm run check` compares its fingerprint.
- Bedded rocks are looked up by place instead of one by one. A test proves the height is identical everywhere.
- The lip beside a rut rises at 60% of the speed the rut sinks, as in the 3D game.

## Step 2: the truck at rest
- **Forces across the road.** The tyres hold the truck in its line, so forces across the road cancel out. What stays is the side slope (grip already spent, and sliding when it runs out) and the weight of the body swinging sideways above the tyres when it leans. That swing is limited by the grip.
- **An axle at the end of its tilt** passes its push on to the frame. Stopping the axle alone made trucks roll over in the ruts.
- **Contact of a leaning tyre** lies square to the ground, not in the plane of the wheel, because a wide tread rolls onto its shoulder.
- **`mesaStock` in trucks.json does not add up:** 1,900 + 105 + 205 = 2,210 kg, but `mass` is 2,230. It stands with 99.1% of its weight on the tyres, inside the 1% target. The number was left alone. Only tests use this truck.

## Step 3: driving
- "Speed in every gear" compares road speed with what the turning wheels and ratios give. The largest gap is tyre slip, under 1%.

