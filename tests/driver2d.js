// A careful driver for tests. t = truck state, sp = truck data, c = course, m = the driver's own memory ({} at the start).
// t: s, v (m/s), low (true in 4L), strain (larger axle), slip (largest tyre slip, m/s). skill 1 = normal, 0.9 = slower.
function driver(t, sp, c, m, skill = 1) {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, trail = c.name === 'trail', quick = sp.lowBelow > 8, v = Math.max(0, t.v);
  const zones = trail ? c.obs.map(o => [o.s - o.half - sp.Lf - 1, o.s + o.half + sp.Lr + 3, o.v * skill, o.need === '4L'])
    : [...c.obs.map(o => [o.s - o.half - 3, o.s + o.half + 2, o.v * (quick ? 1 : 0.75), o.kind !== 'climb' && (quick || o.kind === 'rocks')]),
       ...c.mud.map(q => [q.s - 15, q.s + 15, 14 * Math.sqrt(skill), false]), ...c.fords.map(f => [f.s - 8, f.s + 6, 8.5 * Math.sqrt(skill), false]),
       ...[558, 1396, 2050].map(j => [j - 18, j + 2, 14.5 * Math.sqrt(skill), false])];
  const tries = m.tries && Math.abs(t.s - m.at) < 6 ? m.tries : 0;
  // The line across the road: weave between the boulders, and shift a little after getting stuck
  const b = trail && c.obs.find(o => o.kind === 'boulders'), q = t.s + 3;
  let line = b && Math.abs(q - b.s) <= b.half + 3 ? -0.5 * Math.cos(Math.PI * clamp((q - b.s + b.half - 3.3) / 5.6, -0.5, 5.5)) : 0;
  if (trail) line += [0, 0.35, -0.35][tries % 3];
  // Stuck for 2 s: roll back for 1.7 s, then try again with both locks and more pace
  if (m.back > 0) { m.back--; m.i = 0; return { gas: 0, reverse: 0.4 * clamp((0.95 - t.strain) * 3, 0.1, 1), brake: 0, line, range: t.low ? '4L' : '4H', locks: 2 }; }
  m.still = Math.abs(t.v) < 0.35 ? (m.still || 0) + 1 : 0;
  if (m.still > 260) { m.still = 0; m.back = 200; m.tries = tries + 1; m.at = t.s; }
  let want = trail ? 7 : 40, low = false;
  for (const [a, z, speed, needLow] of zones) if (t.s < z && t.s > a - 70) {
    want = Math.min(want, Math.sqrt(speed ** 2 + 7.2 * Math.max(0, a - t.s)));
    if (needLow) { if (t.s > a - 10) low = true; if (!quick && !t.low) want = Math.min(want, Math.sqrt(0.6 * sp.lowBelow ** 2 + 6.4 * Math.max(0, a - 8 - t.s))); }
  }
  if (tries) want *= 1.2;
  if (t.low && !low && !quick) want = Math.min(want, 0.8 * sp.lowBelow); // slow enough to change back up
  const e = want - v, ease = trail ? clamp((1.02 - t.strain) * 3, 0.15, 1) : 1, calm = trail ? clamp(1.25 - t.slip / 4, 0.3, 1) : 1;
  m.i = clamp((m.i || 0) + e * 0.0035, 0, trail ? 0.75 : 0) * (e < -0.8 ? 0.97 : 1) * (ease < 1 ? 0.985 : 1) * (calm < 1 ? 0.99 : 1);
  return { gas: ease * calm * clamp(e * (trail ? 0.22 : 0.7) + m.i, 0, 1), reverse: 0, brake: clamp((-e - (t.low ? 0.25 : 0.6)) * 0.5, 0, 1), line,
    range: low || t.low && Math.abs(t.v) > sp.lowBelow ? '4L' : '4H', locks: tries ? 2 : trail || low ? 1 : 0 };
}
if (typeof module === 'object') module.exports = { driver };
