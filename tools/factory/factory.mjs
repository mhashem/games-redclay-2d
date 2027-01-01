// The hands of the factory on GitHub. See docs/FACTORY.md.
//   next            what to do now, as one line of JSON
//   claim N         take issue N, so that no other run touches it        free N     give it back
//   verdict PR pass|fail      what the judges said about the newest commit
//   repair PR       count one repair
//   merge PR        into the factory's branch, if and only if the rules allow it
//   stuck N         hand issue N to the owner
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ci, marks, need, next } from './rules.mjs';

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
  return { number, sha, base: p.base.ref, issue: Number(p.head.ref.match(/^factory\/(\d+)$/)?.[1]), ours: p.head.repo?.full_name === repo, title: p.title, comments: comments(number), files: list(`pulls/${number}/files`).map(f => f.filename),
    ci: ci(list(`commits/${sha}/check-runs`, x => x.check_runs), cfg.ci), behind: api(`compare/${cfg.branch}...${sha}`).behind_by > 0, conflict: p.mergeable_state === 'dirty' };
}
function look() {
  const raw = list('issues?state=open').filter(i => !i.pull_request), ready = i => i.labels.some(l => l.name === 'ready');
  const prs = list(`pulls?state=open&base=${cfg.branch}`).filter(p => /^factory\/\d+$/.test(p.head.ref) && p.head.repo?.full_name === repo).map(p => pull(p.number));
  const issues = raw.map(i => ({ number: i.number, title: i.title, labels: i.labels.map(l => l.name), trusted: trusted(i.user), blocked: ready(i) && (i.issue_dependencies_summary ? i.issue_dependencies_summary.blocked_by > 0 : api(`issues/${i.number}/dependencies/blocked_by`).some(b => b.state === 'open')), comments: i.comments ? comments(i.number) : [] }));
  return { issues, prs, now: Date.now() };
}

const [what, a, b] = process.argv.slice(2), n = Number(a), bad = m => { console.error(m); process.exit(1); };
if (what !== 'next' && !(n > 0)) bad('Say which: node tools/factory/factory.mjs next | claim N | free N | verdict PR pass|fail | repair PR | merge PR | stuck N');
if (what === 'next') console.log(JSON.stringify(next(look(), cfg)));
else if (what === 'claim') say(n, 'The factory works on this now.\n<!-- factory claim -->');
else if (what === 'free') say(n, 'The factory has put this down.\n<!-- factory free -->');
else if (what === 'repair') say(n, `Repair ${marks(comments(n)).filter(m => m.what === 'repair').length + 1} of ${cfg.repairs}.\n<!-- factory repair -->`);
else if (what === 'verdict') { if (b !== 'pass' && b !== 'fail') bad('pass or fail?'); const p = pull(n); say(n, `The judges say: **${b}**, for \`${p.sha.slice(0, 7)}\`.\n<!-- factory ${b} ${p.sha} -->`); }
else if (what === 'stuck') { api(`issues/${n}/labels`, { labels: ['stuck'] }); say(n, 'The factory gives this to the owner.\n<!-- factory free -->'); }
else if (what === 'merge') {
  const p = pull(n), s = need(p, cfg);
  if (p.base !== cfg.branch || !p.issue || !p.ours) bad(`Only a factory/N branch of this repository, and only into ${cfg.branch}.`);
  if (s.do !== 'merge') bad(`Not yet: ${s.why}.`);
  // Pinned to the commit that was checked and judged
  api(`pulls/${n}/merge`, { sha: p.sha, merge_method: 'squash', commit_title: `${p.title} (#${n})` }, 'PUT'); console.log(`#${n} is on ${cfg.branch}.`);
} else bad(`I do not know "${what}".`);
