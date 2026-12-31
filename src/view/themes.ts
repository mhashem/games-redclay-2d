// How each land looks: which pictures, how the ground is coloured and lit, what grows beside the road.
import type { CourseName } from '../sim/game';

export type LandLook = 'jungle' | 'desert' | 'snow' | 'canyon';
type Tint = [number, number, number, number];
export interface Theme {
  /** Name of the picture set. */
  id: LandLook; road: string; verge: string;
  /** Back to front: picture, share of the road's speed, height in metres, how far its foot sinks. `fill`: the forest closes over the top of the screen. */
  layers: [string, number, number, number][]; fill: boolean;
  /** Colour of clay, gravel, verge, moss, mud, stone, timber (the fourth number takes the picture's own colour out), and of the earth below with the depth where it starts. */
  soil: [Tint, Tint, Tint, Tint, Tint, Tint, Tint, Tint];
  /** Sun with the darkest shade under trees, light of the sky, haze with its strength, and how much gravel, moss on the verge and moss on stones. */
  sun: Tint; air: Tint; haze: Tint; mix: Tint;
  /** `dry`: how much dust its ground gives, 0 to 1. */ dust: number; dry: number; clod: number; loose: number; water: [near: number, far: number, deep: number]; glow: [number, number];
  tall: string[]; low: string[]; many: [tall: number, low: number, front: number]; tint: [number, number, number];
}
const jungle: Theme = {
  id: 'jungle', road: 'clay', verge: 'litter', fill: true, layers: [['range', 0.03, 15, 0.42], ['hills', 0.07, 11, 0.42], ['far', 0.22, 8.5, 0], ['middle', 0.42, 9.5, 0], ['near', 0.70, 10, 0]],
  soil: [[1.42, 0.98, 0.80, 0], [1.22, 0.86, 0.70, 0], [0.66, 0.66, 0.5, 0], [0.72, 1.02, 0.62, 0], [1.26, 0.70, 0.44, 0], [1.62, 1.42, 1.18, 0], [1.05, 0.92, 0.74, 0], [1, 1, 1, 99]],
  sun: [1.62, 1.34, 0.98, 0.42], air: [0.40, 0.47, 0.50, 0], haze: [0.66, 0.74, 0.66, 0.22], mix: [0.7, 1, 0.85, 0], dust: 0xe0b08c, dry: 0.8, clod: 0x3a2014, loose: 0xb99a80, water: [0x57553a, 0x9aa389, 0x3f3a22], glow: [0xffb45e, 0.055],
  tall: ['bush', 'palm', 'banana', 'shrub', 'fernt', 'bush'], low: ['fern', 'anth', 'cala', 'grass', 'fern', 'fernt'], many: [1, 1, 1], tint: [0xc4ccb0, 0xe6ead0, 0x9aa080]
};
const desert: Theme = {
  id: 'desert', road: 'desert-road', verge: 'desert-verge', fill: false, layers: [['desert-range', 0.02, 7, 0.06], ['desert-hills', 0.06, 7.6, 0.10], ['desert-far', 0.16, 7, 0.02], ['desert-middle', 0.36, 6.6, 0], ['desert-near', 0.68, 5.6, 0]],
  soil: [[1.02, 0.98, 0.92, 0], [1.75, 1.30, 0.92, 0.5], [1.04, 1.0, 0.94, 0], [1.9, 1.4, 0.9, 1], [1.4, 1.0, 0.7, 0.4], [3.1, 2.2, 1.5, 0], [1.05, 0.92, 0.74, 0], [0.62, 0.44, 0.33, 1.1]],
  sun: [1.62, 1.32, 0.96, 0.92], air: [0.42, 0.47, 0.54, 0], haze: [0.93, 0.80, 0.62, 0.20], mix: [0.22, 0, 0, 0], dust: 0xf4d8ab, dry: 1, clod: 0xc89a63, loose: 0xc79a72, water: [0x5c5f45, 0xa8a78a, 0x4a4228], glow: [0xffb45e, 0.05],
  tall: ['bush', 'shrub', 'stone', 'fern'], low: ['grass', 'fern', 'stone2', 'grass', 'shrub', 'grass'], many: [0.20, 0.30, 0.45], tint: [0xf2e6d2, 0xffffff, 0xe6d4b4]
};
const snow: Theme = {
  id: 'snow', road: 'snow-road', verge: 'snow-verge', fill: false, layers: [['snow-range', 0.02, 9.5, 0.06], ['snow-hills', 0.06, 8, 0.10], ['snow-far', 0.18, 8.6, 0.02], ['snow-middle', 0.38, 8.2, 0], ['snow-near', 0.68, 7.4, 0]],
  soil: [[1.12, 1.15, 1.22, 0.3], [1.5, 1.55, 1.65, 1], [0.84, 0.86, 0.90, 0.2], [3.1, 3.3, 3.6, 1], [1.25, 1.35, 1.5, 0.9], [1.28, 1.28, 1.36, 0.6], [1.0, 0.94, 0.86, 0.2], [0.40, 0.33, 0.28, 1.5]],
  sun: [1.36, 1.22, 1.05, 0.74], air: [0.46, 0.55, 0.70, 0], haze: [0.80, 0.87, 0.95, 0.30], mix: [0.05, 0, 1, 0], dust: 0xf3f8ff, dry: 0.35, clod: 0xe6eef8, loose: 0xa9adb8, water: [0x3f5c68, 0x9db8c8, 0x24404c], glow: [0xbfd8ff, 0.04],
  tall: ['tall', 'bush', 'tall2', 'stone', 'small', 'shrub'], low: ['grass', 'stone2', 'shrub', 'grass', 'grass', 'stone2'], many: [0.26, 0.28, 0.35], tint: [0xe8eef8, 0xffffff, 0xe0e8f4]
};
const canyon: Theme = {
  id: 'canyon', road: 'canyon-road', verge: 'canyon-verge', fill: false, layers: [['canyon-range', 0.02, 9, 0.06], ['canyon-hills', 0.06, 9, 0.08], ['canyon-far', 0.16, 8.4, 0.02], ['canyon-middle', 0.36, 9, 0], ['canyon-near', 0.68, 8.4, 0]],
  soil: [[1.0, 0.94, 0.90, 0], [1.75, 1.02, 0.74, 0.4], [1.0, 0.96, 0.92, 0], [1.5, 1.0, 0.7, 0.8], [1.4, 0.85, 0.6, 0.3], [2.75, 1.42, 0.95, 0.2], [1.05, 0.92, 0.74, 0], [0.60, 0.33, 0.24, 1.0]],
  sun: [1.62, 1.30, 0.96, 0.90], air: [0.40, 0.45, 0.54, 0], haze: [0.90, 0.72, 0.60, 0.20], mix: [0.45, 0, 0, 0], dust: 0xeab08c, dry: 0.9, clod: 0xa85a3a, loose: 0xc4714f, water: [0x5c5038, 0xa09078, 0x46301e], glow: [0xffb45e, 0.05],
  tall: ['tall', 'stone', 'bush', 'shrub', 'stone', 'tall'], low: ['grass', 'stone2', 'bush', 'grass', 'shrub', 'stone2'], many: [0.34, 0.36, 0.45], tint: [0xf0e2d6, 0xffffff, 0xe2ccba]
};
const LOOKS: Record<LandLook, Theme> = { jungle, desert, snow, canyon };
export const themeOf = (course: CourseName): Theme => LOOKS[course as LandLook] ?? jungle;
/** Every picture a land needs besides those of the jungle. */
export const picturesOf = (t: Theme): string[] => t.id === 'jungle' ? [] : [t.road, t.verge, ...t.layers.map(l => l[0]), `${t.id}-sky`, `${t.id}-plants`];
