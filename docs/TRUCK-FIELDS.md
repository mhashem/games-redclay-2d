## What each field means

| Field | Meaning |
| --- | --- |
| `mass`, `sprung` | Whole truck with a 75 kg driver; everything above the axles. kg |
| `I` | Resistance to pitch, yaw and roll, kg m². Yaw is unused in 2D |
| `Lf`, `Lr` | Balance point to front and rear axle, m |
| `cg`, `axleY` | Height of the balance point and of the wheel centres at rest, from the same zero, m |
| `track` | Half the distance between left and right wheel, m |
| `R` | Tyre radius, m |
| `base` | Distance of spring and damper from the centre line, m |
| `spring`, `bump`, `rebound` | N/m and Ns/m, per side |
| `up`, `down` | Suspension travel either way from rest, m |
| `shaft`, `blow` | What the axle can take: twist in Nm per half-shaft, blow in N |
| `foot`, `od`, `rim` | Tread width, tyre and rim diameter, mm |
| `road`, `trail`, `floor` | Tyre pressures, psi. `floor` is the lowest the rim allows |
| `launch`, `centre`, `portal` | Torque share at a standstill; front share of the centre differential; how far the axle sits above the wheel centre, m |
| `half` | Half width, then nose and tail distance from the balance point, m |
| `inch` | Size class of the tyre as people call it; `od` is the true diameter |
| `tread` | Grip of this tread against an ordinary one on dirt, mud, rock, packed snow and ice |
| `lamps` | Tail lamps, \[forward, up\] in the axes of `hull`. Only where something, such as a spare wheel, sticks out further than they do |
| `hull` | Points \[forward, up\] in metres, measured from the whole truck’s balance point along the road and from the same zero as `cg` in height. Make two convex shapes: the points below 1 m are the lower body, the rest are the cab, which reaches down to meet it |


Only the seven vehicles of 1 January use these:

| Field | Meaning |
| --- | --- |
| `rearTyre` | Wheels of the rear axle where they differ: `R`, `axleY`, `tyre` and the numbers of the tyre |
| `clutch` | Friction clutch: Nm it carries, rpm where it bites, rpm where it holds fully |
| `belt` | Belt drive: tallest ratio (`gears` has the lowest), rpm with the pedal up and on full gas |
| `drag`, `park`, `cool` | Drag of the engine, hold of the brakes at rest, heat the gearbox takes; 1 is an ordinary truck |
| `spool` | Axles that are always locked: `F`, `R` or both |
| `gas` (in `front`, `rear`) | Column of nitrogen above the piston at rest, m, in place of a steel spring |
| `bears` | Load the tyre is made for, N |
| `chains` (in `tyre`) | Snow chains: grip on snow and on ice, against an ordinary tyre |
