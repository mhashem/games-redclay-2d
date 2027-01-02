// Loads the physics, which is written in Rust (core/) and runs as WebAssembly, and reads and writes its numbers.
// Everything the truck, the soil and the stones do 240 times a second happens over there. This side builds the courses and hands them over.
import { WASM } from './core.gen';
import type { Surface } from './ground';

interface Core {
  memory: WebAssembly.Memory; desk(): number; names(which: number): number; props(): number; thing_size(): number;
  strip_new(samples: number, cells: number): number; host_new(id: number): number; ground_free(g: number): void; strip_line(g: number): number; strip_props(g: number): number;
  strip_layer(g: number): void; strip_ford(g: number, s: number, level: number): void; strip_print(g: number, s: number): number; strip_press(g: number, s: number, depth: number, share: number, slump: number): void; strip_heal(g: number): void; strip_version(g: number): number;
  ground_ask(g: number, what: number, s: number): number;
  loose_new(n: number, flat: number): number; loose_free(o: number): void; loose_things(o: number): number; loose_reset(o: number, g: number): void; loose_wake(o: number, s: number): void; loose_step(o: number, g: number): void;
  truck_new(n: number, g: number, s: number, range: number, psi: number): number; truck_free(t: number): void; truck_state(t: number): number; truck_place(t: number, g: number, s: number, line: number): void;
  truck_step(t: number, g: number, loose: number, gas: number, brake: number, hand: number, line: number, steer: number, locks: number, manual: number, crawl: number): void;
  truck_mu(t: number, g: number, s: number, l: number): number; splashes(): number;
  soil_rigid(b: number, d: number, n: number): number; soil_sink(b: number, r: number, p: number, n: number, slip: number, depth: number): void; soil_drag(b: number, from: number, to: number): number; soil_push(b: number, r: number, p: number, n: number, length: number, carried: number, j: number): number;
}

// ---------- Surfaces that live on this side: the pads and wide courses of the tests ----------
const hosts: Surface[] = [];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ask = (id: number, what: number, s: number, l: number): number => {
  const g = hosts[id];
  switch (what) {
    case 0: return g.height(s, l); case 1: return Math.max(clamp01(g.stone(s, l) * 40), g.hard?.(s) ?? 0); case 2: return g.wet(s); case 3: return g.grip(s); case 4: return g.cold?.(s) ?? 0; case 5: return g.loose?.(s) ?? NaN; case 6: return g.soft?.(s) ?? 0;
    case 7: return g.fresh ? (g.fresh(s + 0.2, l) - g.fresh(s - 0.2, l)) / 0.4 : 0; case 8: return g.print(s, l); case 9: return g.water(s); default: return g.pad?.(s, l) ?? NaN;
  }
};
const bed = (id: number, s: number): number => { const b = hosts[id].bed?.(s); if (!b) return 0; const q = b.soil; write([q.n, q.kc, q.kphi, q.c, q.tan, q.K, q.floor, b.depth, b.share]); return 1; };
const press = (id: number, s: number, l: number, half: number, depth: number, share: number, slump: number): void => hosts[id].press(s, l, half, depth, share, slump);

const bytes = Uint8Array.from(atob(WASM), c => c.charCodeAt(0)), made = await WebAssembly.instantiate(bytes, { host: { ask, bed, press } });
export const core = made.instance.exports as unknown as Core;

// ---------- Its memory ----------
/** The memory as numbers. It moves when it grows, which only happens when something new is made: `fresh` looks again. */
export let mem = new Float64Array(core.memory.buffer);
export const fresh = <T>(v: T): T => { if (mem.buffer !== core.memory.buffer) mem = new Float64Array(core.memory.buffer); return v; };
const desk = core.desk() / 8;
/** Puts numbers where the other side expects a list. */
export function write(list: ArrayLike<number>, at = 0): number { fresh(0); mem.set(list, desk + at); return list.length; }
export const read = (at: number): number => mem[desk + at];

/** Frees what is over there when nobody here holds it any more. */
const gone = new FinalizationRegistry<() => void>(free => free());
export const freeWith = (owner: object, free: () => void): void => gone.register(owner, free);

const handles = new WeakMap<Surface, number>();
/** The other side's name for a ground. The game's own brings one, any other surface is asked from there, call by call. */
export function groundOf(g: Surface): number {
  const own = (g as { handle?: number }).handle; if (own) return own;
  let h = handles.get(g); if (!h) { h = fresh(core.host_new(hosts.push(g) - 1)); handles.set(g, h); } return h;
}

// ---------- Names ----------
const camel = (name: string) => name.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
const names = (which: number): string[] => { const n = core.names(which); return new TextDecoder().decode(new Uint8Array(core.memory.buffer, desk * 8, n)).trim().split(/\s+/); };
export const FRAME = names(0), AXLE = names(1), WHEEL = names(2), WHOLE = names(3), END = names(4), TYRE = names(5);

/** Gives a class a property for each number over there. `this.at` says where its first one is. Yes and no are kept as 1 and 0. */
export function numbers(owner: { prototype: object }, list: string[], yesNo: string[] = []): void {
  list.forEach((name, k) => {
    const key = camel(name); if (key in owner.prototype) return;
    Object.defineProperty(owner.prototype, key, yesNo.includes(key) ? { get(this: { at: number }) { return mem[this.at + k] !== 0; }, set(this: { at: number }, v: boolean) { mem[this.at + k] = v ? 1 : 0; } } : { get(this: { at: number }) { return mem[this.at + k]; }, set(this: { at: number }, v: number) { mem[this.at + k] = v; } });
  });
}
/** Front and rear of something, as a list of two that lives over there. */
export function pair<T extends number | boolean>(at: number, yesNo = false): T[] {
  const list = [0, 0] as unknown as T[]; for (const i of [0, 1]) Object.defineProperty(list, i, { enumerable: true, get: () => yesNo ? mem[at + i] !== 0 : mem[at + i], set: (v: T) => { mem[at + i] = Number(v); } }); return list;
}
