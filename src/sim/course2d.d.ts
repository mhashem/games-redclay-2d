// Types for the course code. The code itself is never edited.
export interface Obstacle { kind: string; s: number; half: number; v: number; need: string }
export interface Mud { s: number; len: number; deep?: number }
export interface Ford { s: number; level: number; depth: number }
export interface Course {
  name: string; LEN: number; START: number; FINISH: number;
  obs: Obstacle[]; mud: Mud[]; fords: Ford[]; rocks: [number, number, number, number][];
  base(s: number): number; stone(s: number, l: number): number; wet(s: number): number; grip(s: number): number;
  /** Only on our own trails (lands.ts): how loose the ground is, bare rock, frozen water, and what the picture shows on top. */
  loose?(s: number): number; hard?(s: number): number; soft?(s: number): number; ice?(s: number): number; bed?(s: number): import('./soil').Bed | null; look?(s: number, l: number): number;
  detail(s: number, l: number): number; ground(s: number, l: number): number;
}
export function course(name: string): Course;
export function noise(x: number, y: number): number;
export function smooth(a: number, b: number, v: number): number;
export function lerp(a: number, b: number, t: number): number;
export function clamp(v: number, a: number, b: number): number;
export function rng(seed: number): () => number;
