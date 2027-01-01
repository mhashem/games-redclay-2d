// What the factory does next. Plain rules on what GitHub shows, no AI and no memory: the same issues and pull requests always give the same step.
// docs/FACTORY.md explains them, tests/factory.test.ts holds them.

const named = (x, l) => x.labels.includes(l), rank = x => ['P1', 'P2', 'P3'].findIndex(p => named(x, p));
// Only these say which part of the game an issue touches. Any other label says nothing about that, and then the issue runs alone: a new area has to be added here.
const AREAS = new Set(['vehicles', 'physics', 'surfaces', 'water', 'snow', 'controls', 'art', 'sound', 'rules', 'accessibility']);
const areas = x => x.labels.filter(l => AREAS.has(l));

/** Marks the factory leaves in comments, oldest first. Only the last line of a comment counts, so that a mark somebody quotes means nothing. Only comments of trusted writers are handed in. */
export const marks = comments => comments.flatMap(c => { const m = c.body.match(/(?:^|\n)<!-- factory (claim|free|merged|stuck|repair|rerun|retro|pass|fail)(?: ([0-9a-f]{7,40}))? -->\s*$/); return m ? [{ what: m[1], sha: m[2] ?? '', at: c.at }] : []; });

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

/** How often somebody took this issue since it last got any further: a commit, a pull request, a repair, a verdict, a merge. Whether those runs died or gave it back makes no difference. */
export function tries(issue, pr) {
  const since = Math.max(pr?.at ?? 0, issue.since ?? 0, ...[...marks(issue.comments), ...marks(pr?.comments ?? [])].filter(x => !['claim', 'free'].includes(x.what)).map(x => x.at));
  return marks(issue.comments).filter(x => x.what === 'claim' && x.at > since).length;
}

/** Files that only the owner may change. "dir/" means all in it, "**\/name" that name in any folder. */
// Capitals do not count: on the owner's Mac "claude.md" is read as "CLAUDE.md".
export const forbidden = (files, ownerOnly) => files.filter(file => ownerOnly.some(only => {
  const f = file.toLowerCase(), o = only.toLowerCase();
  if (o.startsWith('**/')) return o.endsWith('/') ? `/${f}`.includes(o.slice(2)) : `/${f}`.endsWith(o.slice(2));
  return o.endsWith('/') ? f.startsWith(o) : f === o;
}));

/** What one open pull request needs. Repairs count from the last time the owner sent it back. */
export function need(pr, cfg, now) {
  const all = marks(pr.comments), m = all.slice(all.findLastIndex(x => x.what === 'stuck') + 1), repairs = m.filter(x => x.what === 'repair').length, verdict = m.filter(x => (x.what === 'pass' || x.what === 'fail') && x.sha === pr.sha).at(-1)?.what;
  const mend = why => repairs < cfg.repairs ? { do: 'repair', why } : { do: 'give-up', why: `${why}, after ${repairs} repairs` };
  const no = forbidden(pr.files, cfg.ownerOnly);
  if (no.length) return { do: 'give-up', why: `it changes files that only the owner may change: ${no.join(', ')}` };
  if (pr.unsure) return { do: 'wait', why: 'GitHub is still working out whether it fits on the branch' };
  if (pr.conflict) return mend(`it no longer fits on the branch: merge origin/${cfg.branch} into it and resolve the conflict`);
  // Once per commit the failed checks get a second chance: a test phone that dies says nothing about the change
  const again = m.findLast(x => x.what === 'rerun' && x.sha === pr.sha);
  if (pr.ci === 'red') {
    if (pr.running && now - Math.max(pr.at, again?.at ?? 0) <= cfg.checksMinutes * 60e3) return { do: 'wait', why: 'a check is red, and others are still running' };
    // GitHub starts nothing anew while a run is unfinished: then only a new commit helps
    if (pr.running && !again) return mend('a check is red, and another never ended');
    if (!again) return { do: 'rerun', why: 'a check is red, perhaps by chance' };
    return now - again.at < 5 * 60e3 ? { do: 'wait', why: 'the failed checks are starting again' } : mend('a check is red, twice');
  }
  if (verdict === 'fail') return mend('a judge said no');
  if (pr.behind) return { do: 'update', why: 'the branch has moved on' };
  if (pr.ci === 'waiting') return now - Math.max(pr.at, again?.at ?? 0) > cfg.checksMinutes * 60e3 ? mend('the checks never ended') : { do: 'wait', why: 'the checks are still running' };
  return verdict === 'pass' ? { do: 'merge', why: 'every check is green and every judge said yes' } : { do: 'judge', why: 'the checks are green' };
}

/** May the factory touch this issue at all? The owner says so with labels, at any time, also halfway. */
export const allowed = i => i.trusted && named(i, 'ready') && !['needs-owner', 'spec', 'stuck'].some(l => named(i, l));

/** A reason to stop everything, or nothing. */
export function halt(issues, cfg) {
  const off = issues.find(i => named(i, 'factory-off')), stuck = issues.filter(i => named(i, 'stuck'));
  return off ? `#${off.number} carries the label factory-off` : stuck.length >= cfg.stuck ? `${stuck.length} issues are stuck and wait for the owner: ${stuck.map(i => `#${i.number}`).join(', ')}` : '';
}

const ORDER = ['close', 'merge', 'give-up', 'rerun', 'repair', 'update', 'judge'], merged = i => i.merged || marks(i.comments).some(x => x.what === 'merged');

/** How many merges nobody has looked back on yet. A retro leaves its mark on the newest merge, before it starts: one that changes nothing, or dies, is not asked for again. Newest first. */
export const unseen = merged => { const i = merged.findIndex(p => marks(p.comments).some(x => x.what === 'retro')); return i < 0 ? merged.length : i; };

/** The next step. Finishing comes before starting. */
export function next({ issues, prs, now, merges = 0, retroOpen = false }, cfg) {
  const why = halt(issues, cfg); if (why) return { do: 'stop', why };
  const at = new Map(issues.map(i => [i.number, i])), busy = i => held(i, now, cfg.claimMinutes), idle = (i, p) => tries(i, p) >= cfg.tries, lost = `${cfg.tries} runs in a row got nowhere with it`;
  const mine = prs.filter(p => at.has(p.issue) && allowed(at.get(p.issue)) && !merged(at.get(p.issue)));
  const open = [
    ...issues.filter(i => merged(i) && !busy(i) && !named(i, 'stuck')).map(i => ({ do: idle(i) ? 'give-up' : 'close', issue: i.number, why: 'it is merged, but nobody wrote it down yet' })),
    ...mine.filter(p => !busy(at.get(p.issue))).map(p => ({ ...(idle(at.get(p.issue), p) ? { do: 'give-up', why: lost } : need(p, cfg, now)), pr: p.number, issue: p.issue, sha: p.sha })),
    ...issues.filter(i => allowed(i) && !merged(i) && !busy(i) && idle(i) && !prs.some(p => p.issue === i.number)).map(i => ({ do: 'give-up', issue: i.number, why: lost }))
  ];
  for (const d of ORDER) { const s = open.find(x => x.do === d); if (s) return s; }
  if (merges >= cfg.retroAfter && !retroOpen) return { do: 'retro', why: `${merges} merges since the last one` };
  const begun = new Set(mine.map(p => p.issue)), work = [...mine.map(p => at.get(p.issue)), ...issues.filter(i => !begun.has(i.number) && busy(i))];
  const free = issues.filter(i => allowed(i) && !merged(i) && !i.blocked && rank(i) >= 0 && !prs.some(p => p.issue === i.number) && !busy(i)).sort((a, b) => rank(a) - rank(b) || a.number - b.number);
  if (work.length < cfg.atOnce) {
    // Two at once only where they do not touch the same part of the game. Where nobody said which part that is, it runs alone.
    const taken = new Set(work.flatMap(areas)), dark = i => !areas(i).length, alone = [...work, ...free.slice(0, 1)].some(dark), i = work.length ? alone ? undefined : free.find(x => !dark(x) && !areas(x).some(a => taken.has(a))) : free[0];
    if (i) return { do: 'build', issue: i.number, why: `${i.title} (${i.labels.find(l => /^P\d$/.test(l))})` };
  }
  if (work.length) return { do: 'wait', why: `${work.map(i => `#${i.number}`).join(', ')} under way` };
  return { do: 'idle', why: 'no ready issue is left without an open blocker' };
}
