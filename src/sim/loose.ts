// Loose rocks and branches lying on the obstacles. A tyre climbs over them and shoves them along.
// This side says what lies where; how it moves is in core/src/loose.rs.
import { core, freeWith, fresh, groundOf, numbers, write } from './core';
import { rng, type Course } from './course2d.js';
import { TRACK, type Surface } from './ground';

/** Radius, length across the road, mass, where it is, how fast it moves and how far it has turned. */
export interface Thing { kind: 'rock' | 'branch'; shape: number; r: number; len: number; mass: number; s: number; l: number; y: number; vs: number; vy: number; turn: number }
/** `of` keeps the stones over there alive as long as anybody holds one here. */
class Stone { constructor(readonly at: number, readonly of: Loose, readonly kind: Thing['kind'], readonly shape: number) { } } numbers(Stone, ['r', 'len', 'mass', 's', 'l', 'y', 'vs', 'vy', 'turn']);
const ROCKS: Record<string, number> = { climb: 10, rocks: 9, boulders: 9, steps: 5, drop: 10, side: 5, ruts: 3, washout: 7, gully: 4, stairs: 4, slab: 4 };

export class Loose {
  readonly things: Thing[]; readonly handle: number; 

  constructor(private readonly ground: Surface & { course: Course; flat: boolean }) {
    const R = rng(5), c = ground.course, trail = c.name !== 'race', lie: { kind: Thing['kind']; shape: number; numbers: number[] }[] = [];
    const put = (kind: Thing['kind'], s: number, l: number, r: number, len = 0) => { const mass = kind === 'rock' ? 4.19 * r ** 3 * 0.7 * 2600 : 3.14 * r * r * len * 650, turn = R() * 6.28; lie.push({ kind, shape: Math.floor(R() * 1000), numbers: [r, len, mass, s, l, turn] }); };
    // On the frozen pass the stones lie half buried
    if (trail) for (const o of c.obs) {
      for (let i = 0; i < (ROCKS[o.kind] ?? 0); i++) put('rock', o.s + (R() * 2 - 1) * (o.half - 2), ground.flat ? TRACK : (R() * 2 - 1) * 2.9, ground.flat ? (0.045 + 0.05 * R()) * (c.name === 'snow' ? 0.65 : 1) : 0.09 + 0.11 * R());
      if ((o.kind === 'logs' || o.kind === 'ruts' || o.kind === 'side') && c.name === 'trail') for (let i = 0; i < 3; i++) put('branch', o.s - o.half - 3 + R() * 6, ground.flat ? TRACK : (R() * 2 - 1) * 1.6, 0.035 + 0.03 * R(), 1.1 + R());
    }
    write(lie.flatMap(o => o.numbers)); const own = this.handle = fresh(core.loose_new(lie.length, ground.flat ? 1 : 0)), at = core.loose_things(own) / 8, size = core.thing_size(); freeWith(this, () => core.loose_free(own));
    this.things = lie.map((o, i) => new Stone(at + i * size, this, o.kind, o.shape) as unknown as Thing); this.reset();
  }

  /** Back to where it all lay at the start. */
  reset(): void { core.loose_reset(this.handle, groundOf(this.ground)); }
  /** Pick what lies near the truck. Everything else sleeps. */
  wake(s: number): void { core.loose_wake(this.handle, s); }
  /** One step of the game. */
  step(): void { core.loose_step(this.handle, groundOf(this.ground)); }
}
