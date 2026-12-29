import type { Course } from '../src/sim/course2d.js';
export function driver(t: { s: number; v: number; low: boolean; strain: number; slip: number }, sp: object, c: Course, memory: object, skill?: number): { gas: number; reverse: number; brake: number; line: number; range: string; locks: number };
