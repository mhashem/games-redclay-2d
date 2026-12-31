// Best results and choices, kept in the browser and, in the app, with the app as well. If storage is blocked the game goes on without it.
import type { Best, CourseName } from '../sim/game';
import { phone } from './phone';
export const KEY = 'red-clay-run-2d'; const memory: Record<string, unknown> = {};
function all(): Record<string, unknown> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>; } catch { return memory; } }
export function read<T>(name: string, other: T): T { const v = all()[name] ?? memory[name]; return v === undefined ? other : v as T; }
export function write(name: string, value: unknown): void { memory[name] = value; try { const text = JSON.stringify({ ...all(), [name]: value }); localStorage.setItem(KEY, text); phone.save(text); } catch { /* kept in memory until the page closes */ } }
export const bestOf = (course: CourseName, truck: string): Best | null => read<Best | null>(`${course}:${truck}`, null);
export const keep = (course: CourseName, truck: string, b: Best): void => write(`${course}:${truck}`, b);
