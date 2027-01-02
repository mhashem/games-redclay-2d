// What lies under a tyre, and what comes of it. One place decides, and the rest of the view asks here. It only reads the simulation.
import type { Ground } from '../sim/ground';
import { clamp } from '../sim/course2d.js';
import { SOILS } from '../sim/soil';

/** What this table knows so far. Sand, rock, mud and water still count as dirt. */
export type Surface = 'dirt' | 'packed snow' | 'fresh snow' | 'ice' | 'wood';
/** How much of the tread meets each surface; together 1. */
export type Mix = Partial<Record<Surface, number>>;
/** The nature of a cloud. `life`, `grow` and `lift` are measured against the dust of dry earth, which is 1. */
export interface Cloud {
  /** How fast a wheel has to roll, or to spin, before it gives any, m/s. Without it every movement does. */ from?: { roll: number; spin: number };
  life: number; grow: number; lift: number; /** How fast it comes down in still air, m/s. Below zero it rises. */ fall: number;
  /** Height against width, and what it is drawn with. */ flat: number; look: 'billow' | 'veil';
}
export const DUST: Cloud = { life: 1, grow: 1, lift: 1, fall: -0.10, flat: 1, look: 'billow' };

/**
 * Fine snow: a low veil that is down again after half a second to a second. Tuned by eye, but for where it begins: 4.2 m/s is just over 15 km/h,
 * and a tyre that only rolls through a drift slips up to 2.5 m/s, one with the gas on the floor 3 to 4.
 */
const POWDER: Cloud = { from: { roll: 4.2, spin: 2.5 }, life: 0.32, grow: 0.55, lift: 0.6, fall: 1.5, flat: 0.31, look: 'veil' };
/** Solid bits that a wheel throws. A surface without an entry has none of its own yet. */
export interface Throw {
  look: 'lump' | 'chip';
  /** How fast the wheel has to spin before it throws any, m/s, and how many a second it throws for each m/s more. */ spin: { from: number; each: number };
  /** The same for a wheel that only rolls, and for one that rolls on snow chains. */ roll?: { from: number; each: number }; chains?: { from: number; each: number };
  /** What is deep is ploughed up as well: from which speed, and how many a second for each m/s more; on the way in those of `entry` seconds at once; and how hard it is pushed, against mud, which is 1. */
  bow?: { from: number; each: number; entry: number; push: number };
  /** Smallest and largest, m across. */ across: [number, number]; /** Flattest and steepest way out, above the ground, rad. */ up: [number, number];
}
/** Issue #37 asks for lumps of 3 to 12 cm and for crumbs above 20 km/h. Every other number of these three is a guess tuned by eye, the sizes of crumbs and chips too. */
const LUMPS: Throw = { look: 'lump', spin: { from: 0.8, each: 22 }, bow: { from: 1.5, each: 20, entry: 0.9, push: 2.2 }, across: [0.03, 0.12], up: [0.35, 1.0] };
/** 5.6 m/s is 20 km/h. */
const CRUMBS: Throw = { look: 'lump', spin: { from: 1.5, each: 14 }, roll: { from: 5.6, each: 7 }, across: [0.02, 0.055], up: [0.12, 0.36] };
const CHIPS: Throw = { look: 'chip', spin: { from: 1, each: 36 }, chains: { from: 1, each: 8 }, across: [0.02, 0.05], up: [0.1, 0.5] };
/** Up to this speed of the tread, 40 km/h, snow holds in it; above it flies out again, m/s. From issue #38. */
export const HOLDS = 11.1;
/** What packs into a tread that rolls on it: how fast, against mud, which is 1; how full the tread gets, 0 to 1; and up to which speed anything new holds, m/s. */
export interface Cling { fast: number; most: number; upTo: number }
/** Guesses tuned by eye, but for `HOLDS`. In a drift there is always more of it. */
const DEEP: Cling = { fast: 1.5, most: 1, upTo: Infinity }, FILM: Cling = { fast: 0.3, most: 0.45, upTo: HOLDS };
/** The mark a tyre leaves where it sinks in too little for a rut: how clear it is, 0 to 1, where the tyre only rolls and where it spins. Guesses tuned by eye. */
export interface Track { roll: number; spin: number }
/** From which wheelspin a mark gets clearer, and how much more makes it as clear as it gets, m/s. A tyre that only rolls slips up to 0.5. Guesses too. */
const SCUFF = { from: 0.7, full: 3 };
/** Wetter than this the ground runs together again behind the tyre, 0 to 1. A guess. */
const RUNS = 0.35;
/** What comes of each surface: how much it gives against the plain ground of its land, the cloud it gives, what flies off it, what clings to a tyre, and the mark that stays. */
const TABLE: Record<Surface, { much: number; cloud: Cloud; throws?: Throw; clings?: Cling; track?: Track }> = {
  dirt: { much: 1, cloud: DUST, track: { roll: 0.55, spin: 1 } },
  'packed snow': { much: 1, cloud: POWDER, throws: CRUMBS, clings: FILM, track: { roll: 0.7, spin: 1 } },
  'fresh snow': { much: 2.7, cloud: POWDER, throws: LUMPS, clings: DEEP },
  ice: { much: 0, cloud: POWDER, throws: CHIPS, track: { roll: 0, spin: 0.6 } },
  wood: { much: 0, cloud: DUST }
};

/** What lies under a wheel. */
export function under(g: Ground, { s }: { s: number }): Mix {
  if (g.wood(s)) return { wood: 1 };
  if (!g.snowy) return { dirt: 1 }; if (g.cold(s) > 1) return { ice: 1 };
  const bed = g.bed(s), fresh = bed?.soil === SOILS.snow ? bed.share : 0; return { 'packed snow': 1 - fresh, 'fresh snow': fresh };
}
/** The cloud a mix gives, and how much of it: every surface adds its part, the one with the most of it decides the kind. */
export function cloudOn(mix: Mix): { much: number; cloud: Cloud } {
  let much = 0, most = -1, cloud = DUST;
  for (const [name, share] of Object.entries(mix) as [Surface, number][]) { const o = TABLE[name], part = share * o.much; much += part; if (part > most) { most = part; cloud = o.cloud; } }
  return { much, cloud };
}
const mostOf = (mix: Mix): Surface => (Object.entries(mix) as [Surface, number][]).reduce((a, b) => b[1] > a[1] ? b : a)[0];
/** What flies off a mix, and what of it clings to a tyre: the surface with the most of it decides. */
export const throwsOn = (mix: Mix): Throw | undefined => TABLE[mostOf(mix)].throws;
export const clingsOn = (mix: Mix): Cling | undefined => TABLE[mostOf(mix)].clings;
/** The mark a wheel leaves on a mix: every surface adds its part. Bare rock takes none but the rubber of a tyre that spins. */
export function trackOn(mix: Mix, o: { slip: number; rock: number; wet: number; water: boolean }): { pressed: number; rubber: number } {
  if (o.water || o.wet > RUNS) return { pressed: 0, rubber: 0 };
  const scuff = clamp((Math.abs(o.slip) - SCUFF.from) / SCUFF.full, 0, 1); let pressed = 0;
  for (const [name, share] of Object.entries(mix) as [Surface, number][]) { const k = TABLE[name].track; if (k) pressed += share * (k.roll + (k.spin - k.roll) * scuff); }
  return { pressed: pressed * (1 - o.rock), rubber: scuff * o.rock };
}
