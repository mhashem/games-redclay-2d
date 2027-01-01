export function marks(comments: object[]): { what: string; sha: string; at: number }[];
export function ci(runs: object[], required: string[]): 'green' | 'red' | 'waiting';
export function held(issue: object, now: number, minutes: number): boolean;
export function deaths(issue: object): number;
export function forbidden(files: string[], ownerOnly: string[]): string[];
export function need(pr: object, cfg: object, now: number): { do: string; why: string };
export function allowed(issue: object): boolean;
export function halt(issues: object[], cfg: object): string;
export function next(seen: { issues: object[]; prs: object[]; now: number; merges?: number; retroOpen?: boolean }, cfg: object): { do: string; why: string; issue?: number; pr?: number; sha?: string };
