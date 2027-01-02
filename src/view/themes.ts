// How each land looks: its drawings, how fast every layer of the backdrop goes by, and the colours of dust, mud and water.
import type { CourseName } from '../sim/game';
import drawn from '../data/lands.json';

export type LandLook = 'jungle' | 'desert' | 'snow' | 'canyon';
/** Where things lie in the pictures of a land, as tools/art/drawn.py put them there. Sizes in pixels; `rows` of the backdrop: top, height, and how far the drawing reaches above the ground line. */
export interface Drawn {
  sky: string[]; earth: string[]; /** Place across the drawing (0 to 1), height above the ground line, radius, colour. */ sun: [number, number, number, string];
  colours: { ink: string; body: string; mid: string; light: string; mud: string[]; soft: string[]; rock: string[] };
  back: { size: [number, number]; scale: number; rows: Record<string, [number, number, number]> };
  road: { size: [number, number]; rows: Record<string, [number, number]>; /** Left, top, width, height, the point that stands on the ground, pixels per pixel of the drawing. */ pieces: Record<string, [number, number, number, number, number, number, number]> };
}
export interface Theme {
  /** Name of the picture set. */ id: LandLook; drawn: Drawn;
  /** Back to front: row of the backdrop, share of the road's speed, and how much of the road's rise and fall it follows. */
  layers: [string, number, number][];
  /** `dry`: how much dust its ground gives, 0 to 1. */ dust: number; dry: number; clod: number; water: [near: number, line: number, deep: number];
  /** What a tyre leaves on its hard ground: red, green, blue, and how much of that lies between two blocks of the tread, 0 to 1. Tuned by eye. */ mark: [number, number, number, number];
  /** What stands behind the road, what lies there, what grows at its edge, and how much of each. */
  tall: string[]; low: string[]; edge: string[]; many: [tall: number, low: number, edge: number]; /** Size of the tall ones. */ grown: number;
}
export const hex = (c: string): number => parseInt(c.slice(1), 16);
/** A colour as the graphics card takes it, 0 to 1 each, with a fourth number that travels along. */
export const rgb = (c: string, a = 0): [number, number, number, number] => { const v = hex(c); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255, a]; };
/** Earth shows the blocks of the tread in the darker colour that lies below its surface. Packed snow is pressed to a bright band. */
const earthy = (d: { colours: { body: string } }): Theme['mark'] => rgb(d.colours.body, 0.2);
const jungle: Theme = {
  id: 'jungle', drawn: drawn.jungle as unknown as Drawn, layers: [['clouds', 0.012, 0], ['far', 0.03, 0], ['trees', 0.10, 0.12], ['wood', 0.24, 0.35], ['front', 0.45, 0.62]],
  mark: earthy(drawn.jungle), dust: 0xf0c39a, dry: 0.8, clod: 0x5a3024, water: [0x5fa595, 0xe4f3df, 0x2b6660],
  tall: ['tuft0', 'tuft1', 'tuft2', 'tuft3', 'tuft4', 'tuft5'], low: ['stone0', 'stone1', 'stone2'], edge: ['tuft1', 'tuft3', 'tuft5'], many: [0.62, 0.26, 0.40], grown: 1.25
};
const desert: Theme = {
  id: 'desert', drawn: drawn.desert as unknown as Drawn, layers: [['clouds', 0.012, 0], ['far', 0.025, 0], ['dunes', 0.06, 0], ['middle', 0.15, 0.15], ['front', 0.34, 0.40]],
  mark: earthy(drawn.desert), dust: 0xffe6b4, dry: 1, clod: 0xd39a55, water: [0x6fae9c, 0xf6f0cf, 0x3d7a70],
  tall: ['tuft0', 'tuft1', 'tuft2', 'tuft3', 'tuft4', 'tuft5'], low: ['stone0', 'stone1', 'stone2'], edge: ['stone1', 'stone2'], many: [0.34, 0.24, 0.14], grown: 1.1
};
const snow: Theme = {
  id: 'snow', drawn: drawn.snow as unknown as Drawn, layers: [['clouds', 0.012, 0], ['far', 0.025, 0], ['peaks', 0.07, 0], ['wood', 0.20, 0.30], ['front', 0.42, 0.60]],
  mark: [1, 1, 1, 0.55], dust: 0xffffff, dry: 0.35, clod: 0x4b5e70, water: [0x6fb6dc, 0xeefaff, 0x2c6893],
  tall: ['low0', 'low1', 'low2', 'low3', 'low4'], low: ['stone0', 'stone1', 'stone2'], edge: ['low1', 'low3'], many: [0.40, 0.26, 0.14], grown: 1.2
};
const canyon: Theme = {
  id: 'canyon', drawn: drawn.canyon as unknown as Drawn, layers: [['clouds', 0.012, 0], ['far', 0.03, 0], ['mesas', 0.10, 0], ['front', 0.32, 0.45]],
  mark: earthy(drawn.canyon), dust: 0xf7b48c, dry: 0.9, clod: 0x9c4a31, water: [0x6aa79f, 0xf4e6cf, 0x2f6f72],
  tall: ['tuft0', 'tuft1', 'tuft2', 'tuft3', 'tuft4', 'tuft5'], low: ['stone0', 'stone1', 'stone2'], edge: ['stone1', 'stone2'], many: [0.16, 0.34, 0.16], grown: 1.55
};
const LOOKS: Record<LandLook, Theme> = { jungle, desert, snow, canyon };
export const themeOf = (course: CourseName): Theme => LOOKS[course as LandLook] ?? jungle;
/** The three pictures of a land: backdrop, what lies in the earth, the road with all that stands beside it. */
export const picturesOf = (t: Theme): string[] => ['back', 'earth', 'road'].map(n => `${t.id}-${n}`);
