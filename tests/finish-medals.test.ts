// Who wins which medal in the race. Two drivers set the limits in src/data/rules.json: the quick one of racer.ts and the careful one of player.ts.
// A third only holds the gas, and must not win. After a change of the physics these tests print the limits that fit it.
import { beforeAll, describe, expect, test } from 'vitest';
import { Game, type Pedals } from '../src/sim/game';
import { player } from './player';
import { NERVES, racer } from './racer';
import { say, TRUCKS } from './kit';
import type { Range, TruckSpec } from '../src/sim/trucks';

const MEDAL = ['nothing', 'bronze', 'silver', 'gold'];
interface Row { id: string; best: number; full: Game[]; careful: Game; limits: number[] }
const rows: Row[] = [];

/** One race to the end. It pauses after each, so the memory of races gone by is given back. */
async function race(P: TruckSpec, driver: (g: Game) => () => Pedals): Promise<Game> {
  const g = new Game('race', P), feet = driver(g); while (g.phase !== 'done') { if (g.time > 500) throw new Error(`${P.id} is still at ${g.truck.s.toFixed(0)} m`); g.step(feet()); g.events.length = 0; }
  await new Promise(r => setTimeout(r, 5)); return g;
}
/** Presses the gas to the floor this many seconds after the start, and never lifts. */
const floored = (late: number) => (g: Game) => () => ({ gas: g.time < late ? 0 : 1, brake: 0, hand: false });
/** Before the start, this player has chosen a range and tapped Tyres so often. */
const set = (range: Range, taps: number, driver: (g: Game) => () => Pedals) => (g: Game) => { g.setRange(range); for (let i = 0; i < taps; i++) g.stepTyres(); return driver(g); };
const careful = (g: Game) => { const m = { gas: 0, still: 0, back: 0 }; return () => player(g, m); };

beforeAll(async () => {
  for (const P of TRUCKS) {
    const quick: number[] = []; for (const n of NERVES) quick.push((await race(P, g => racer(g, n))).time);
    const full: Game[] = []; for (const late of [0, 0.1, 0.2, 0.3, 0.5]) full.push(await race(P, floored(late)));
    for (const range of P.modes) for (const taps of [0, 1, 2, 3]) full.push(await race(P, set(range, taps, floored(0))));
    const best = Math.min(...quick), calm = await race(P, careful); rows.push({ id: P.id, best, full, careful: calm, limits: [best * 1.05, best * 1.15, calm.time * 1.1].map(Math.round) });
  }
  const line = (...cells: (string | number)[]) => cells.map((c, i) => String(c)[i ? 'padStart' : 'padEnd'](i ? 9 : 12)).join(''), told = (g: Game) => `${g.time.toFixed(0)} ${MEDAL[g.medal]}`.padStart(13);
  say([line('vehicle', 'best', 'gold', 'silver', 'bronze') + '     full gas      careful', ...rows.map(r => line(r.id, r.best.toFixed(1), ...r.limits) + told(r.full[0]) + told(r.careful))].join('\n'));
  say(`"medals": {\n${rows.map(r => `    "${r.id}": [${r.limits.join(', ')}]`).join(',\n')}\n  }`);
}, 600_000);

describe('the medals of the race', () => {
  test('a player who holds the gas all the way wins gold in no vehicle, and silver in three at most, whatever the range and however much air is let out of the tyres', () => {
    expect(rows.flatMap(r => r.full.filter(g => g.medal === 3).map(g => `${r.id}, ${g.truck.range}, ${g.truck.psi} psi: ${g.time.toFixed(1)} s`))).toEqual([]); expect(rows.filter(r => r.full.some(g => g.medal >= 2)).length).toBeLessThanOrEqual(3);
  });
  test('a careful player wins at least bronze in every vehicle', () => { expect(rows).toHaveLength(13); for (const r of rows) expect(r.careful.medal, r.id).toBeGreaterThan(0); });
  test('a quick driver who lifts before the jumps is the one who wins gold: the limits are 5% and 15% above his best of twenty races, and 10% above the careful player', () => {
    expect(Object.fromEntries(TRUCKS.map(P => [P.id, P.medals2D]))).toEqual(Object.fromEntries(rows.map(r => [r.id, r.limits])));
  });
});
