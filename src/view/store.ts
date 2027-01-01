// Best results and choices, kept in the browser and, in the app, with the app as well. If storage is blocked the game goes on without it.
import type { Best, CourseName } from '../sim/game';
import { phone } from './phone';
export const KEY = 'red-clay-run-2d'; const memory: Record<string, unknown> = {};
function all(): Record<string, unknown> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>; } catch { return memory; } }
export function read<T>(name: string, other: T): T { const v = all()[name] ?? memory[name]; return v === undefined ? other : v as T; }
export function write(name: string, value: unknown): void { memory[name] = value; const text = JSON.stringify({ ...memory, ...all(), [name]: value }); phone.save(text); try { localStorage.setItem(KEY, text); } catch { /* kept in memory until the page closes, and by the app */ } }
/** What the app kept from last time. A damaged text is left alone: what the browser has may still be good. */
export function recall(text: string): void { let kept: unknown; try { kept = JSON.parse(text); } catch { return; } if (!kept || typeof kept !== 'object') return; Object.assign(memory, kept); try { localStorage.setItem(KEY, text); } catch { /* read from memory */ } }
export const bestOf = (course: CourseName, truck: string): Best | null => read<Best | null>(`${course}:${truck}`, null);
export const keep = (course: CourseName, truck: string, b: Best): void => write(`${course}:${truck}`, b);
