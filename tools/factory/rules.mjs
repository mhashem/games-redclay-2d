// What the factory does next. Plain rules on what GitHub shows, no AI and no memory: the same issues and pull requests always give the same step.
// docs/FACTORY.md explains them, tests/factory.test.ts holds them.

const named = (x, l) => x.labels.includes(l), rank = x => ['P1', 'P2', 'P3'].findIndex(p => named(x, p));
const STATE = new Set(['bug', 'enhancement', 'ready', 'needs-owner', 'spec', 'stuck', 'P1', 'P2', 'P3']);
const areas = x => x.labels.filter(l => !STATE.has(l));

/** Marks the factory leaves in comments, oldest first. Only comments of trusted writers are handed in. */
export const marks = comments => comments.flatMap(c => [...c.body.matchAll(/<!-- factory (claim|free|repair|pass|fail)(?: ([0-9a-f]{7,40}))? -->/g)].map(m => ({ what: m[1], sha: m[2] ?? '', at: c.at })));

/** One word for all required checks of a commit: green, red or waiting. A check that ran twice counts as it ended last. */
export function ci(runs, required) {
  const last = new Map();
  for (const r of [...runs].sort((a, b) => a.id - b.id)) last.set(r.name, r);
  const all = required.map(n => last.get(n));
  if (all.some(r => r?.status === 'completed' && r.conclusion !== 'success')) return 'red';
  return all.every(r => r?.status === 'completed') ? 'green' : 'waiting';
}

/** Is somebody at work on this issue? A claim ends when it is given back, or by itself after a while, in case a run died. */
export function held(issue, now, minutes) {
  const m = marks(issue.comments).filter(x => x.what === 'claim' || x.what === 'free').at(-1);
  return m?.what === 'claim' && now - m.at < minutes * 60e3;
}

/** Files that only the owner may change. */
export const forbidden = (files, ownerOnly) => files.filter(f => ownerOnly.some(o => o.endsWith('/') ? f.startsWith(o) : f === o));

/** What one open pull request needs. */
export function need(pr, cfg) {
  const m = marks(pr.comments), repairs = m.filter(x => x.what === 'repair').length, verdict = m.filter(x => (x.what === 'pass' || x.what === 'fail') && x.sha === pr.sha).at(-1)?.what;
  const mend = why => repairs < cfg.repairs ? { do: 'repair', why } : { do: 'give-up', why: `${why}, after ${repairs} repairs` };
  const no = forbidden(pr.files, cfg.ownerOnly);
  if (no.length) return { do: 'give-up', why: `it changes files that only the owner may change: ${no.join(', ')}` };
  if (pr.ci === 'red') return mend('a check is red');
  if (verdict === 'fail') return mend('the review or the player said no');
  if (pr.conflict) return mend('it no longer fits on the branch');
  if (pr.behind) return { do: 'update', why: 'the branch has moved on' };
  if (pr.ci === 'waiting') return { do: 'wait', why: 'the checks are still running' };
  return verdict === 'pass' ? { do: 'merge', why: 'every check is green and nobody objects' } : { do: 'judge', why: 'the checks are green' };
}

const ORDER = ['merge', 'give-up', 'repair', 'update', 'judge'];

/** The next step. Finishing comes before starting. */
export function next({ issues, prs, now }, cfg) {
  const off = issues.find(i => named(i, 'factory-off')); if (off) return { do: 'stop', why: `#${off.number} carries the label factory-off` };
  const stuck = issues.filter(i => named(i, 'stuck')); if (stuck.length >= cfg.stuck) return { do: 'stop', why: `${stuck.length} issues are stuck and wait for the owner: ${stuck.map(i => `#${i.number}`).join(', ')}` };
  const at = new Map(issues.map(i => [i.number, i])), busy = n => at.has(n) && held(at.get(n), now, cfg.claimMinutes);
  const mine = prs.filter(p => at.has(p.issue) && !named(at.get(p.issue), 'stuck')), open = mine.filter(p => !busy(p.issue)).map(p => ({ ...need(p, cfg), pr: p.number, issue: p.issue }));
  for (const d of ORDER) { const s = open.find(x => x.do === d); if (s) return s; }
  const begun = new Set(mine.map(p => p.issue)), building = issues.filter(i => !begun.has(i.number) && busy(i.number)), work = [...mine.map(p => at.get(p.issue)), ...building];
  const free = issues.filter(i => i.trusted && named(i, 'ready') && !['needs-owner', 'spec', 'stuck'].some(l => named(i, l)) && !i.blocked && rank(i) >= 0 && !prs.some(p => p.issue === i.number) && !busy(i.number))
    .sort((a, b) => rank(a) - rank(b) || a.number - b.number);
  if (work.length < cfg.atOnce) {
    // Two at once only where they do not touch the same part of the game
    const taken = new Set(work.flatMap(areas)), i = free.find(x => !areas(x).some(a => taken.has(a)));
    if (i) return { do: 'build', issue: i.number, why: `${i.title} (${i.labels.find(l => /^P\d$/.test(l))})` };
  }
  if (work.length) return { do: 'wait', why: `${work.map(i => `#${i.number}`).join(', ')} under way` };
  return { do: 'idle', why: free.length ? 'nothing fits' : 'no ready issue is left without an open blocker' };
}
