// Records drives the way the browser makes them, call by call, for the tests in Rust (core/tests/replay.rs). There the same code runs as an
// ordinary program and has to give the same numbers to the last bit. `npm run test:core` does both.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import type { Input } from '../src/sim/truck';

const DIR = new URL('../core/target/tapes/', import.meta.url).pathname;
/** What a tape is made of. Every number is a double. */
const CALL = 1, DESK = 2, POKE = 3, FILL = 4;
/** The calls that a drive is made of, by their place in this list. The same order as in core/tests/replay.rs. */
const CALLS = ['strip_new', 'host_new', 'strip_layer', 'strip_ford', 'strip_print', 'strip_press', 'strip_heal', 'loose_new', 'loose_reset', 'loose_wake', 'loose_step', 'truck_new', 'truck_place', 'truck_step', 'truck_mu', 'soil_rigid', 'soil_sink', 'soil_drag', 'soil_push', 'ground_free', 'loose_free', 'truck_free', 'strip_version'];

type Raw = Record<string, (...a: number[]) => number> & { memory: WebAssembly.Memory };
let tape: number[] = [], raw: Raw, answers: number[] = [];
/** Memory that this side may write to between two calls, and what was in it after the last one. */
interface Region { kind: number; of: number; at: number; was: Float64Array }
let regions: Region[] = [];
const view = (at: number, n: number) => new Float64Array(raw.memory.buffer, at, n);
/** A number that changes when any bit does. */
export function mark(list: Float64Array): number { let h = 0x811c9dc5; const w = new Uint32Array(list.buffer, list.byteOffset, list.length * 2); for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w[i], 16777619); return h >>> 0; }

function call(name: string, ...a: number[]): number {
  const which = CALLS.indexOf(name); if (which < 0) return raw[name](...a);
  for (const r of regions) { const now = view(r.at, r.was.length); for (let i = 0; i < now.length; i++) if (!Object.is(now[i], r.was[i])) { tape.push(POKE, r.kind, r.of, i, now[i]); r.was[i] = now[i]; } }
  if (name === 'truck_new' || name === 'loose_new') { const n = name === 'truck_new' ? a[0] : a[0] * 6; tape.push(DESK, n); for (const v of view(raw.desk(), n)) tape.push(v); }
  if (name === 'strip_layer' || name.startsWith('soil_')) { tape.push(DESK, 8); for (const v of view(raw.desk(), 8)) tape.push(v); }
  answers = []; const out = raw[name](...a) ?? 0, heard = answers, args = a.length;
  if (name === 'truck_new') regions.push({ kind: 0, of: out, at: raw.truck_state(out), was: new Float64Array(STATE) });
  if (name === 'loose_new') regions.push({ kind: 1, of: out, at: raw.loose_things(out), was: new Float64Array(a[0] * raw.thing_size()) });
  if (name.endsWith('_free')) regions = regions.filter(r => r.of !== a[0]);
  // What it did, as one number: the truck and the stones, all of them
  let sum = 0; for (const r of regions) { const now = view(r.at, r.was.length); r.was.set(now); sum = Math.imul(sum, 31) + mark(r.was) >>> 0; }
  if (name === 'soil_sink') sum = mark(view(raw.desk() + 128, 4).slice());
  tape.push(CALL, which, args, ...a, out, sum, heard.length); for (const v of heard) tape.push(v); return out;
}
let STATE = 0;

/** The line and the properties of a course are written straight into memory, once, before the first drive. */
function fill(strip: number, samples: number): void { tape.push(FILL, strip, samples); for (const v of view(raw.strip_line(strip), samples)) tape.push(v); for (const v of new Float32Array(raw.memory.buffer, raw.strip_props(strip), samples * raw.props())) tape.push(v); }

const load = async () => ({ ...await import('../src/sim/truck'), ...await import('../src/sim/ground'), ...await import('../src/sim/loose'), ...await import('../src/sim/trucks'), soil: await import('../src/sim/soil'), kit: await import('./kit'), wide: await import('./wide') });
let sim: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
  const real = WebAssembly.instantiate.bind(WebAssembly) as (b: BufferSource, i: WebAssembly.Imports) => Promise<WebAssembly.WebAssemblyInstantiatedSource>;
  vi.stubGlobal('WebAssembly', { ...WebAssembly, instantiate: async (bytes: BufferSource, imports: WebAssembly.Imports) => {
    const host = imports.host as Record<string, (...a: number[]) => number>, heard: typeof host = {
      ask: (...a) => { const v = host.ask(...a); answers.push(a[1], a[2], a[3], v); return v; },
      bed: (...a) => { const v = host.bed(...a); answers.push(20, a[1], v, ...v ? view(raw.desk(), 9) : []); return v; },
      press: (...a) => { host.press(...a); answers.push(21, ...a.slice(1)); return 0; } };
    const made = await real(bytes, { host: heard }); raw = made.instance.exports as unknown as Raw;
    const exports = Object.fromEntries(Object.keys(raw).map(k => [k, CALLS.includes(k) ? (...a: number[]) => call(k, ...a) : raw[k]])); return { instance: { exports } };
  } });
  vi.resetModules(); sim = await load(); const { FRAME, AXLE, WHEEL } = await import('../src/sim/core'); STATE = FRAME.length + 12 + 2 * AXLE.length + 4 * WHEEL.length + 1 + 48;
});
const keep = (name: string): void => { expect(tape.length).toBeGreaterThan(1000); writeFileSync(DIR + name + '.tape', Buffer.from(Float64Array.from(tape).buffer)); tape = []; regions = []; };

/** A busy driver: every pedal, every switch, both ways. */
const busy = (v: number) => (t: { v: number }, i: number): Input => ({ gas: i % 2600 > 2300 ? 0 : t.v < v ? 0.5 : 0, brake: i % 2600 > 2300 ? 0.5 : t.v > v * 1.6 ? 0.4 : 0, hand: i % 1500 < 30, steer: Math.sin(i / 200), locks: Math.floor(i / 700) % 3, manual: i % 3100 > 2800, crawl: i % 1900 > 1500 ? 1 + i % 3 : 0 });

describe('drives for the tests in Rust', () => {
  test.each([['trail', 'ridge', 3], ['desert', 'atlas', 7], ['snow', 'mesa', 3], ['canyon', 'clash', 3], ['race', 'clay', 14], ['trail', 'clashcage', 4]] as const)('%s with %s, as the game plays it', (name, id, v) => {
    const g = new sim.Ground(name), P = sim.spec(id); fill(g.handle, Math.ceil((g.course.LEN + 60 + 40) / 0.04)); const o = new sim.Loose(g), t = new sim.Truck(P, g, g.course.START), way = busy(v); t.loose = o; t.planar = true; t.setRange('4L');
    for (let i = 0; i < 120 * 60; i++) {
      if (i === 3000) t.setRange(P.modes.includes('2H') ? '2H' : '4H'); if (i === 4000) t.setRange('4L'); if (i % 900 === 899) t.askGear(i % 1800 === 899 ? 1 : -1); if (i === 100) t.setPressure(18);
      if (i === 5000) { g.heal(); o.reset(); t.repair(); t.place(g.course.obs[3].s); } if (i === 6200) t.y += 3; // and dropped once
      o.wake(t.s); t.step(way(t, i)); t.events.length = 0; o.step();
    }
    g.press(300, 0, 0, 0.1, 1, 0.6); g.print(300); expect(g.version).toBeGreaterThan(0); t.mu(200); keep(`${name}-${id}`);
  });
  test.each([['trail', 'ridge', 3], ['race', 'clay', 16]] as const)('%s with %s, four wheels wide as in the specification', (name, id, v) => {
    const g = new sim.wide.Wide(name), t = new sim.Truck(sim.spec(id), g, g.course.START), o = new sim.Loose(g), way = busy(v); t.loose = o;
    for (let i = 0; i < 120 * 14; i++) { if (i === 700) { t.wr = 2.5; t.y += 0.6; } if (i === 1100) t.setRange('4H'); o.wake(t.s); t.step({ ...way(t, i), ...i > 900 ? { line: 0.6 } : {} }); t.events.length = 0; o.step(); }
    keep(`wide-${name}-${id}`);
  });
  test('backing up with one side on ice', () => {
    const t = new sim.Truck(sim.spec('ridge'), sim.kit.pad(undefined, (_, l) => l < 0 ? 0.03 : 0.9), 0); sim.kit.run(t, {}, 1); t.setRange('4L'); sim.kit.run(t, {}, 1.2); sim.kit.run(t, { brake: 0.4 }, 1.1);
    expect(t.dir).toBe(-1); expect(Math.abs(t.wheels[2].om - t.wheels[3].om) * t.sp.R).toBeGreaterThan(1.5); keep('ice');
  });
  test('the soils', () => {
    const { SOILS, rigid, sink, drag, push } = sim.soil, T = { b: 0.265, R: 0.42, p: 200000 };
    for (const S of Object.values(SOILS)) for (const N of [0, 500, 5000, 20000]) for (const i of [0, 0.3, 1]) { const at = sink(S, T, N, i, 0.4); rigid(S, T.b, T.R * 2, N); drag(S, T.b, 0, at.rest); drag(S, T.b, at.rest, 0); push(S, T, N, at, i * at.length); }
    keep('soils');
  });
});
