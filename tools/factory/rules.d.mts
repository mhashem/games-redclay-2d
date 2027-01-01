export function marks(comments: object[]): { what: string; sha: string; at: number }[];
export function ci(runs: object[], required: string[]): 'green' | 'red' | 'waiting';
export function held(issue: object, now: number, minutes: number): boolean;
export function forbidden(files: string[], ownerOnly: string[]): string[];
export function need(pr: object, cfg: object): { do: string; why: string };
export function next(seen: { issues: object[]; prs: object[]; now: number }, cfg: object): { do: string; why: string; issue?: number; pr?: number };
