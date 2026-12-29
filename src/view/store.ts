// Best results and choices, kept in the browser. If storage is blocked the game goes on without it.
import type { Best, CourseName } from '../sim/game';
const KEY = 'red-clay-run-2d', memory: Record<string, unknown> = {};
function all(): Record<string, unknown> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>; } catch { return memory; } }
export function read<T>(name: string, other: T): T { const v = all()[name] ?? memory[name]; return v === undefined ? other : v as T; }
export function write(name: string, value: unknown): void { memory[name] = value; try { localStorage.setItem(KEY, JSON.stringify({ ...all(), [name]: value })); } catch { /* kept in memory until the page closes */ } }
export const bestOf = (course: CourseName, truck: string): Best | null => read<Best | null>(`${course}:${truck}`, null);
export const keep = (course: CourseName, truck: string, b: Best): void => write(`${course}:${truck}`, b);
