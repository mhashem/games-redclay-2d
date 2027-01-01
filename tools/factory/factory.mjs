// The hands of the factory on GitHub. See docs/FACTORY.md.
//   next                          what to do now, as one line of JSON
//   show ISSUE|PR                 its text, without a word by strangers
//   claim ISSUE   free ISSUE      take it, so that no other run touches it, and give it back
//   verdict PR SHA pass|fail      what the judges said about that commit
//   repair PR                     count one repair
//   merge PR                      into the factory's branch, if and only if the rules allow it
//   stuck ISSUE                   hand it to the owner
//   post ISSUE|PR FILE            a comment from a file, with any hidden marks taken out
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { allowed, ci, halt, marks, need, next } from './rules.mjs';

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
  const p = api(`pulls/${number}`), sha = p.head.sha;
  return { number, sha, issue: Number(p.head.ref.match(/^factory\/(\d+)$/)?.[1]), title: p.title, comments: comments(number), files: list(`pulls/${number}/files`).flatMap(f => [f.filename, f.previous_filename].filter(Boolean)),
    ci: ci(list(`commits/${sha}/check-runs`, x => x.check_runs), cfg.ci), behind: api(`compare/${cfg.branch}...${sha}`).behind_by > 0, conflict: p.mergeable_state === 'dirty', at: Date.parse(api(`commits/${sha}`).commit.committer.date) };
}
function look() {
  const raw = list('issues?state=open').filter(i => !i.pull_request), ready = i => i.labels.some(l => l.name === 'ready');
  const prs = list(`pulls?state=open&base=${cfg.branch}`).filter(p => /^factory\/\d+$/.test(p.head.ref) && p.head.repo?.full_name === repo).map(p => pull(p.number));
  const issues = raw.map(i => ({ number: i.number, title: i.title, labels: i.labels.map(l => l.name), trusted: trusted(i.user), blocked: ready(i) && (i.issue_dependencies_summary ? i.issue_dependencies_summary.blocked_by > 0 : api(`issues/${i.number}/dependencies/blocked_by`).some(b => b.state === 'open')), comments: i.comments ? comments(i.number) : [] }));
  // Merges since the last retro, counted from what GitHub knows
  const past = list(`pulls?state=all&base=${cfg.branch}`).filter(p => p.head.repo?.full_name === repo), retros = past.filter(p => p.head.ref.startsWith('factory-retro')), since = Math.max(0, ...retros.map(p => Date.parse(p.created_at)));
  return { issues, prs, now: Date.now(), merges: past.filter(p => p.merged_at && /^factory\/\d+$/.test(p.head.ref) && Date.parse(p.merged_at) > since).length, retroOpen: retros.some(p => p.state === 'open') };
}

const [what, a, b, c] = process.argv.slice(2), n = Number(a), bad = m => { console.error(m); process.exit(1); };
const KIND = { claim: 'issue', free: 'issue', stuck: 'issue', verdict: 'pr', repair: 'pr', merge: 'pr', show: '', post: '' };
if (what !== 'next') {
  if (!(what in KIND) || !(n > 0)) bad('next | show N | claim ISSUE | free ISSUE | verdict PR SHA pass|fail | repair PR | merge PR | stuck ISSUE | post N FILE');
  // An issue and a pull request share their numbers, and a mark in the wrong place would be lost without a word
  const pr = !!api(`issues/${n}`).pull_request; if (KIND[what] && pr !== (KIND[what] === 'pr')) bad(`#${n} is ${pr ? 'a pull request' : 'an issue'}. "${what}" takes the number of ${KIND[what] === 'pr' ? 'the pull request' : 'the issue'}.`);
}
if (what === 'next') console.log(JSON.stringify(next(look(), cfg)));
else if (what === 'show') { const i = api(`issues/${n}`); if (!trusted(i.user)) bad(`#${n} was written by a stranger.`); console.log([`# ${i.title}`, i.labels.map(l => l.name).join(', '), i.body ?? '', ...comments(n).map(m => `--- ${new Date(m.at).toISOString()}\n${m.body}`)].join('\n\n')); }
else if (what === 'claim') say(n, 'The factory works on this now.\n<!-- factory claim -->');
else if (what === 'free') say(n, 'The factory has put this down.\n<!-- factory free -->');
else if (what === 'repair') say(n, `The factory repairs this. At most ${cfg.repairs} times.\n<!-- factory repair -->`);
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
