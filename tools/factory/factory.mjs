// The hands of the factory on GitHub. See docs/FACTORY.md.
//   next                          what to do now, as one line of JSON
//   show ISSUE|PR                 its text, without a word by strangers
//   list [WORDS]                  the owner's issues, open and closed, that contain these words
//   claim ISSUE   free ISSUE      take it, so that no other run touches it, and give it back
//   verdict PR SHA pass|fail      what the judges said about that commit
//   repair PR                     count one repair
//   rerun PR                      start the failed checks once more
//   merge PR                      into the factory's branch, if and only if the rules allow it
//   retro                         note that somebody looks back on the merges so far
//   stuck ISSUE                   hand it to the owner
//   post ISSUE|PR FILE            a comment from a file, with any hidden marks taken out
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { allowed, ci, halt, need, next, unseen } from './rules.mjs';

const cfg = JSON.parse(readFileSync(new URL('config.json', import.meta.url), 'utf8'));
const repo = process.env.GITHUB_REPOSITORY ?? execFileSync('git', ['remote', 'get-url', 'origin']).toString().trim().replace(/\.git$/, '').split(/[/:]/).slice(-2).join('/');
const owner = repo.split('/')[0];
const api = (path, body, method = body ? 'POST' : 'GET') => { const t = execFileSync('gh', ['api', `repos/${repo}/${path}`, '-X', method, ...(body ? ['--input', '-'] : [])], { input: body ? JSON.stringify(body) : undefined, maxBuffer: 1e8 }).toString(); return t ? JSON.parse(t) : null; };
const list = (path, pick = x => x) => { const out = []; for (let p = 1; ; p++) { const a = pick(api(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${p}`)); out.push(...a); if (a.length < 100) return out; } };
// The repository is public: strangers may write, but only these are listened to
const trusted = u => u?.login === owner || u?.login === 'claude[bot]';
const comments = n => list(`issues/${n}/comments`).filter(c => trusted(c.user)).map(c => ({ body: c.body ?? '', at: Date.parse(c.created_at) }));
const say = (n, body) => api(`issues/${n}/comments`, { body });

function pull(number) {
  // After every merge GitHub works out anew what still fits, and says "null" until it knows
  let p = api(`pulls/${number}`); for (let i = 0; i < 6 && p.mergeable === null; i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000); p = api(`pulls/${number}`); }
  const sha = p.head.sha, runs = list(`commits/${sha}/check-runs`, x => x.check_runs);
  return { number, sha, issue: Number(p.head.ref.match(/^factory\/(\d+)$/)?.[1]), title: p.title, comments: comments(number), files: list(`pulls/${number}/files`).flatMap(f => [f.filename, f.previous_filename].filter(Boolean)),
    ci: ci(runs, cfg.ci), running: runs.some(r => r.status !== 'completed'), behind: api(`compare/${cfg.branch}...${sha}`).behind_by > 0, unsure: p.mergeable === null, conflict: p.mergeable === false, at: Math.max(Date.parse(p.created_at), Date.parse(api(`commits/${sha}`).commit.committer.date)) };
}
// What the factory has merged, newest first
const built = prs => prs.filter(p => p.merged_at && /^factory\/\d+$/.test(p.head.ref)).sort((x, y) => Date.parse(y.merged_at) - Date.parse(x.merged_at));
function look() {
  const raw = list('issues?state=open').filter(i => !i.pull_request), ready = i => i.labels.some(l => l.name === 'ready');
  const prs = list(`pulls?state=open&base=${cfg.branch}`).filter(p => /^factory\/\d+$/.test(p.head.ref) && p.head.repo?.full_name === repo).map(p => pull(p.number));
  // A merge counts because GitHub shows it, also when the owner did it by hand or the run died before it wrote that down
  const past = list(`pulls?state=all&base=${cfg.branch}`).filter(p => p.head.repo?.full_name === repo), done = new Set(built(past).map(p => Number(p.head.ref.slice(8))));
  // Closing a pull request, merged or not, ends one chapter of the issue: earlier runs no longer count against it
  const closed = n => Math.max(0, ...past.filter(p => p.closed_at && p.head.ref === `factory/${n}`).map(p => Date.parse(p.closed_at)));
  const issues = raw.map(i => ({ number: i.number, merged: done.has(i.number), since: closed(i.number), title: i.title, labels: i.labels.map(l => l.name), trusted: trusted(i.user), blocked: ready(i) && (i.issue_dependencies_summary ? i.issue_dependencies_summary.blocked_by > 0 : api(`issues/${i.number}/dependencies/blocked_by`).some(b => b.state === 'open')), comments: i.comments ? comments(i.number) : [] }));
  return { issues, prs, now: Date.now(), merges: unseen(built(past).slice(0, cfg.retroAfter).map(p => ({ comments: comments(p.number) }))), retroOpen: past.some(p => p.state === 'open' && p.head.ref.startsWith('factory-retro')) };
}

const [what, a, b, c] = process.argv.slice(2), n = Number(a), bad = m => { console.error(m); process.exit(1); };
const KIND = { claim: 'issue', free: 'issue', stuck: 'issue', verdict: 'pr', repair: 'pr', rerun: 'pr', merge: 'pr', show: '', post: '' };
if (!['next', 'list', 'retro'].includes(what)) {
  if (!(what in KIND) || !(n > 0)) bad('next | list [WORDS] | retro | show N | claim ISSUE | free ISSUE | verdict PR SHA pass|fail | repair PR | rerun PR | merge PR | stuck ISSUE | post N FILE');
  // An issue and a pull request share their numbers, and a mark in the wrong place would be lost without a word
  const pr = !!api(`issues/${n}`).pull_request; if (KIND[what] && pr !== (KIND[what] === 'pr')) bad(`#${n} is ${pr ? 'a pull request' : 'an issue'}. "${what}" takes the number of ${KIND[what] === 'pr' ? 'the pull request' : 'the issue'}.`);
}
if (what === 'next') console.log(JSON.stringify(next(look(), cfg)));
else if (what === 'list') { const words = process.argv.slice(3).map(w => w.toLowerCase()); for (const i of list('issues?state=all')) if (!i.pull_request && trusted(i.user) && words.every(w => `${i.title} ${i.body}`.toLowerCase().includes(w))) console.log(`#${i.number} ${i.state}: ${i.title} (${i.labels.map(l => l.name).join(', ')})`); }
else if (what === 'retro') { const p = built(list(`pulls?state=closed&base=${cfg.branch}`))[0]; if (!p) bad('Nothing is merged yet.'); say(p.number, 'The factory looks back on the merges up to this one.\n<!-- factory retro -->'); }
else if (what === 'show') { const i = api(`issues/${n}`); if (!trusted(i.user)) bad(`#${n} was written by a stranger.`); console.log([`# ${i.title}`, i.labels.map(l => l.name).join(', '), i.body ?? '', ...comments(n).map(m => `--- ${new Date(m.at).toISOString()}\n${m.body}`)].join('\n\n')); }
else if (what === 'claim') say(n, 'The factory works on this now.\n<!-- factory claim -->');
else if (what === 'free') say(n, 'The factory has put this down.\n<!-- factory free -->');
else if (what === 'repair') say(n, `The factory repairs this. At most ${cfg.repairs} times.\n<!-- factory repair -->`);
else if (what === 'rerun') {
  // The mark comes first: should GitHub refuse, this is not tried for ever
  const { sha } = pull(n); say(n, `The failed checks run once more, in case it was chance.\n<!-- factory rerun ${sha} -->`);
  for (const r of list(`actions/runs?head_sha=${sha}`, x => x.workflow_runs)) if (r.status === 'completed' && r.conclusion !== 'success' && r.conclusion !== 'skipped') api(`actions/runs/${r.id}/rerun-failed-jobs`, {});
}
else if (what === 'post') say(n, readFileSync(b, 'utf8').replaceAll('<!--', '&lt;!--'));
else if (what === 'verdict') {
  if (!/^[0-9a-f]{40}$/.test(b ?? '') || !['pass', 'fail'].includes(c)) bad('verdict PR SHA pass|fail, with the sha that "next" gave.');
  if (pull(n).sha !== b) bad('The branch has a newer commit than the one that was judged. Ask for the next step again.');
  say(n, `The judges say: **${c}**, for \`${b.slice(0, 7)}\`.\n<!-- factory ${c} ${b} -->`);
} else if (what === 'stuck') {
  api(`issues/${n}/labels`, { labels: ['stuck'] }); say(n, 'The factory gives this to the owner.\n<!-- factory stuck -->');
  for (const p of list(`pulls?state=open&base=${cfg.branch}&head=${owner}:factory/${n}`)) say(p.number, 'The factory gives this to the owner. Once the label `stuck` is gone, it gets its repairs anew.\n<!-- factory stuck -->');
} else if (what === 'merge') {
  const r = api(`pulls/${n}`); if (r.base.ref !== cfg.branch || !/^factory\/\d+$/.test(r.head.ref) || r.head.repo?.full_name !== repo) bad(`Only a factory/N branch of this repository, and only into ${cfg.branch}.`);
  const p = pull(n);
  const { issues, now } = look(), i = issues.find(x => x.number === p.issue), s = need(p, cfg, now), stop = halt(issues, cfg);
  if (stop) bad(`Stopped: ${stop}.`); if (!i || !allowed(i)) bad(`The owner has taken #${p.issue} back.`); if (s.do !== 'merge') bad(`Not yet: ${s.why}.`);
  // Pinned to the commit that was checked and judged
  api(`pulls/${n}/merge`, { sha: p.sha, merge_method: 'squash', commit_title: `${p.title} (#${n})` }, 'PUT'); say(p.issue, `Merged into \`${cfg.branch}\` with #${n}.\n<!-- factory merged -->`); console.log(`#${n} is on ${cfg.branch}.`);
}
