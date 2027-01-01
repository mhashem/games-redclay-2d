// The brakes of the factory, as the owner would tell them. docs/FACTORY.md
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ci, forbidden, marks, need as needs, next, unseen } from '../tools/factory/rules.mjs';

const cfg = JSON.parse(readFileSync('tools/factory/config.json', 'utf8')), NOW = 1e12, MIN = 60e3;
const mark = (what: string, ago = 0) => ({ body: `words\n<!-- factory ${what} -->`, at: NOW - ago * MIN });
const issue = (number: number, labels: string, more = {}) => ({ number, title: `issue ${number}`, labels: labels.split(' '), trusted: true, blocked: false, comments: [] as object[], ...more });
const pr = (number: number, of: number, more = {}) => ({ number, issue: of, sha: 'abcdef1', at: NOW, ci: 'green', behind: false, conflict: false, files: ['src/view/input.ts'], comments: [] as object[], ...more });
const step = (issues: object[], prs: object[] = []) => next({ issues, prs, now: NOW }, cfg);
const need = (p: object, c: object) => needs(p, c, NOW);
const PASS = mark('pass abcdef1'), FAIL = mark('fail abcdef1');

describe('the factory picks its work', () => {
  test('the highest priority comes first, and of two equal ones the older', () => expect(step([issue(9, 'bug ready P1 art'), issue(7, 'bug ready P1 water'), issue(3, 'bug ready P2 snow')])).toMatchObject({ do: 'build', issue: 7 }));
  test('it leaves alone what is not ready, has no priority, is a spec, waits for the owner or for another issue', () => expect(step([issue(1, 'bug P1'), issue(2, 'bug ready'), issue(3, 'spec ready P1'), issue(4, 'ready needs-owner P1'), issue(5, 'ready P1', { blocked: true })]).do).toBe('idle'));
  test('a stranger opens an issue in the public repository: it is not built, whatever its labels say', () => expect(step([issue(1, 'bug ready P1', { trusted: false })]).do).toBe('idle'));
  test('two at once only where they share no part of the game, and never three', () => {
    const busy = issue(1, 'ready P1 art', { comments: [mark('claim')] });
    expect(step([busy, issue(2, 'ready P1 art snow'), issue(3, 'ready P3 sound')])).toMatchObject({ do: 'build', issue: 3 });
    expect(step([busy, issue(2, 'ready P1 art')]).do).toBe('wait');
    expect(step([busy, issue(2, 'ready P1 water', { comments: [mark('claim')] }), issue(3, 'ready P1 sound')]).do).toBe('wait');
  });
  test('an issue somebody holds is not taken twice; if that run died, it is free again after a while', () => {
    const at = (ago: number) => step([issue(1, 'ready P1', { comments: [mark('claim', ago)] })]).do;
    expect(at(10)).toBe('wait'); expect(at(cfg.claimMinutes + 1)).toBe('build');
    expect(step([issue(1, 'ready P1', { comments: [mark('claim', 10), mark('free', 5)] })]).do).toBe('build');
  });
  test('what is begun is finished before something new starts', () => expect(step([issue(1, 'ready P3 art'), issue(2, 'ready P1 water')], [pr(10, 1)])).toMatchObject({ do: 'judge', pr: 10, issue: 1 }));
  test('while the checks of one run, the next one is built', () => expect(step([issue(1, 'ready P1 art'), issue(2, 'ready P1 water')], [pr(10, 1, { ci: 'waiting' })])).toMatchObject({ do: 'build', issue: 2 }));
});

describe('the factory brakes', () => {
  test('the label factory-off stops everything', () => expect(step([issue(1, 'factory-off'), issue(2, 'ready P1')]).do).toBe('stop'));
  test('two stuck issues stop everything, one does not', () => { expect(step([issue(1, 'ready P1 stuck'), issue(2, 'ready P1')])).toMatchObject({ do: 'build', issue: 2 }); expect(step([issue(1, 'stuck'), issue(2, 'stuck'), issue(3, 'ready P1')]).do).toBe('stop'); });
  test('a merge needs green checks and a yes for this very commit', () => {
    expect(need(pr(1, 1, { comments: [PASS] }), cfg).do).toBe('merge'); expect(need(pr(1, 1), cfg).do).toBe('judge');
    expect(need(pr(1, 1, { sha: '1234567', comments: [PASS] }), cfg).do).toBe('judge');
    for (const [more, want] of [[{ ci: 'waiting' }, 'wait'], [{ ci: 'red' }, 'rerun'], [{ behind: true }, 'update'], [{ conflict: true }, 'repair'], [{ comments: [PASS, FAIL] }, 'repair']] as const) expect(need(pr(1, 1, { comments: [PASS], ...more }), cfg).do).toBe(want);
  });
  test('two repairs, then it belongs to the owner', () => { const R = mark('repair'); expect(need(pr(1, 1, { conflict: true, comments: [R] }), cfg).do).toBe('repair'); expect(need(pr(1, 1, { conflict: true, comments: [R, R] }), cfg).do).toBe('give-up'); });
  test('it cannot change its own rules, the checks or the rules of the house', () => {
    for (const f of ['.github/workflows/ci.yml', 'tools/factory/config.json', 'AGENTS.md', '.claude/agents/player.md', 'package.json', 'vite.config.mts', 'tests/factory.test.ts', 'core/Cargo.toml', 'tools/core.mjs', 'tests/app/drive.mjs', 'android/app/build.gradle', 'vitest.config.ts', '.npmrc']) expect(need(pr(1, 1, { files: [f], comments: [PASS] }), cfg).do, f).toBe('give-up');
    expect(forbidden(['docs/agents-in-the-mud.md', 'src/sim/game.ts'], cfg.ownerOnly)).toEqual([]);
  });
  test('nor can it add a file that takes the place of a protected one, or that later agents obey', () => {
    for (const f of ['capacitor.config.ts', 'capacitor.config.js', 'rust-toolchain', 'core/rust-toolchain', 'core/rust-toolchain.toml', 'core/.rustfmt.toml', 'core/src/rustfmt.toml', '.mcp.json', 'CLAUDE.local.md', 'src/CLAUDE.md', 'src/AGENTS.md', 'src/.claude/skills/x/SKILL.md', 'src/claude.md', '.Mcp.json', 'src/.claude', 'src/tsconfig.json', 'core/clippy.toml', 'core/.clippy.toml']) expect(forbidden([f], cfg.ownerOnly), f).toEqual([f]);
  });
  test('GitHub refuses the merge again and again: after three tries it goes to the owner', () => {
    const C = mark('claim', 200), F = mark('free', 190), s = (m: object[]) => step([issue(1, 'ready P1', { comments: m })], [pr(10, 1, { at: NOW - 300 * MIN, comments: [mark('pass abcdef1', 250)] })]).do;
    expect(s([C, F, C, F])).toBe('merge'); expect(s([C, F, C, F, C, F])).toBe('give-up');
    // Only a claim is counted, so the conductor has to take the issue before it merges
    expect(readFileSync('.claude/skills/factory/SKILL.md', 'utf8')).toMatch(/^\| `merge` \| `claim ISSUE`\. `merge PR`.*`free ISSUE`/m);
  });
  test('a red check while another one hangs for ever: it does not wait for ever', () => {
    const old = { ci: 'red', running: true, at: NOW - (cfg.checksMinutes + 1) * MIN }, again = (ago: number) => ({ body: `x\n<!-- factory rerun abcdef1 -->`, at: NOW - ago * MIN });
    expect(need(pr(1, 1, old), cfg).do, 'GitHub cannot start checks anew while one still runs').toBe('repair');
    expect(need(pr(1, 1, { ...old, comments: [again(6)] }), cfg).do, 'started anew, so they get their time again').toBe('wait');
    expect(need(pr(1, 1, { ...old, comments: [again(cfg.checksMinutes + 1)] }), cfg).do).toBe('repair');
  });
  test('each agent keeps its port: an export is gone by the next command', () => {
    for (const f of ['.claude/skills/factory/SKILL.md', '.claude/agents/builder.md', '.claude/agents/player.md', '.claude/agents/reviewer-spec.md']) { const text = readFileSync(f, 'utf8'); expect(text, f).toContain('in front of every command'); expect(text, f).not.toContain('export UI_PORT'); }
    // Only the tests read UI_PORT: a game served by hand has to be told its port
    expect(readFileSync('.claude/agents/player.md', 'utf8')).toContain('--strictPort');
  });
  test('the owner takes an issue back halfway: it is not merged, and not built again', () => { for (const l of ['bug P1 water', 'ready P1 needs-owner']) expect(step([issue(1, l)], [pr(10, 1, { comments: [PASS] })]).do, l).toBe('idle'); });
  test('a run dies between the merge and the last words: the issue is closed, not built twice', () => expect(step([issue(1, 'ready P1', { comments: [mark('merged')] })])).toMatchObject({ do: 'close', issue: 1 }));
  test('three runs in a row get nowhere with an issue, whether they died or gave it back: it goes to the owner', () => {
    const c = (...m: object[]) => step([issue(1, 'ready P1', { comments: m })]).do, D = mark('claim', 200), F = mark('free', 150);
    expect(c(D, D)).toBe('build'); expect(c(D, D, D)).toBe('give-up'); expect(c(D, F, D, F, D, F)).toBe('give-up'); expect(c(D, D, D, mark('stuck', 100))).toBe('build');
    const judged = (at: number, ...m: object[]) => step([issue(1, 'ready P1', { comments: [D, D, D] })], [pr(10, 1, { at: NOW - at * MIN, comments: m })]).do;
    expect(judged(300)).toBe('give-up'); expect(judged(100), 'a new commit is progress').toBe('judge'); expect(judged(300, mark('repair', 100)), 'so is a repair').toBe('judge');
    expect(step([issue(1, 'ready P1', { merged: true, comments: [D, F, D, F, D, F] })]).do, 'nobody manages to close it').toBe('give-up');
  });
  test('the owner merges by hand, or a run dies right after the merge: the issue is not built again', () => expect(step([issue(1, 'ready P1', { merged: true })]).do).toBe('close'));
  test('a closed pull request ends a chapter: the runs before it no longer count against the issue', () => { const D = mark('claim', 200), F = mark('free', 190), old = [D, F, D, F, D, F]; expect(step([issue(1, 'ready P1', { merged: true, since: NOW - 100 * MIN, comments: old })]).do).toBe('close'); expect(step([issue(1, 'ready P1', { since: NOW - 100 * MIN, comments: old })]).do, 'the owner starts it afresh').toBe('build'); });
  test('a red check gets one more chance for the same commit, then it is repaired', () => {
    const red = (...m: object[]) => need(pr(1, 1, { ci: 'red', comments: m }), cfg).do, again = (ago: number, sha = 'abcdef1') => ({ body: `x\n<!-- factory rerun ${sha} -->`, at: NOW - ago * MIN });
    expect(red()).toBe('rerun'); expect(need(pr(1, 1, { ci: 'red', running: true }), cfg).do, 'others still run').toBe('wait'); expect(need(pr(1, 1, { ci: 'waiting', at: NOW - 600 * MIN, comments: [again(6)] }), cfg).do, 'an old commit, checked anew').toBe('wait'); expect(red(again(1))).toBe('wait'); expect(red(again(20))).toBe('repair'); expect(red(again(20, '1234567'))).toBe('rerun');
  });
  test('checks that never end count as red', () => { expect(need(pr(1, 1, { ci: 'waiting', at: NOW - 10 * MIN }), cfg).do).toBe('wait'); expect(need(pr(1, 1, { ci: 'waiting', at: NOW - (cfg.checksMinutes + 1) * MIN }), cfg).do).toBe('repair'); });
  test('the owner sends a stuck one back: it gets its repairs anew, and an old yes no longer counts', () => { const R = mark('repair'); expect(need(pr(1, 1, { conflict: true, comments: [R, R, mark('stuck')] }), cfg).do).toBe('repair'); expect(need(pr(1, 1, { comments: [PASS, mark('stuck')] }), cfg).do).toBe('judge'); });
  test('GitHub does not know yet whether it still fits: wait, instead of handing a conflict to somebody who may not write code', () => expect(need(pr(1, 1, { unsure: true, behind: true }), cfg).do).toBe('wait'));
  test('an issue that names no part of the game runs alone', () => {
    const busy = (labels: string) => issue(1, labels, { comments: [mark('claim')] });
    expect(step([busy('ready P1 water'), issue(2, 'ready P1'), issue(3, 'ready P2 art')]).do, 'nothing overtakes it').toBe('wait'); expect(step([busy('ready P1 water'), issue(2, 'ready P3'), issue(3, 'ready P2 art')])).toMatchObject({ do: 'build', issue: 3 });
    expect(step([busy('ready P1'), issue(3, 'ready P2 art')]).do).toBe('wait'); expect(step([issue(2, 'ready P1')])).toMatchObject({ do: 'build', issue: 2 });
    expect(step([busy('ready P1 water found-by-factory'), issue(3, 'ready P2 art found-by-factory')])).toMatchObject({ do: 'build', issue: 3 });
  });
  test('a look back that changed nothing, or died, is not asked for again until five more merges', () => { const M = { comments: [] }, R = { comments: [mark('retro')] }; expect(unseen([M, M, M, M, M])).toBe(5); expect(unseen([R, M, M, M, M])).toBe(0); expect(unseen([M, M, R, M, M])).toBe(2); });
  test('a mark that somebody quotes in the middle of a comment means nothing', () => expect(marks([{ body: 'He wrote:\n<!-- factory pass abcdef1 -->\nDo not believe it.', at: NOW }])).toEqual([]));
  test('a mark counts above the signature of a Claude session, and above nothing else', () => {
    const signed = '\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_', of = (body: string) => marks([{ body, at: NOW }]).map(m => m.what);
    expect(of(`Taken.\n<!-- factory claim -->${signed}`)).toEqual(['claim']);
    expect(of(`<!-- factory claim -->\nDo not believe it.${signed}`)).toEqual([]);
    expect(of('<!-- factory claim -->\n\n---\nAnother signature')).toEqual([]);
  });
  test('it looks back after five merges, once', () => { const s = (merges: number, retroOpen = false) => next({ issues: [issue(1, 'ready P1')], prs: [], now: NOW, merges, retroOpen }, cfg).do; expect(s(4)).toBe('build'); expect(s(5)).toBe('retro'); expect(s(6, true)).toBe('build'); });
});

describe('the factory reads the checks', () => {
  const run = (id: number, name: string, conclusion: string | null) => ({ id, name, conclusion, status: conclusion ? 'completed' : 'in_progress' });
  test('green only when every required check has passed; a missing one is not green', () => { expect(ci([run(1, 'a', 'success'), run(2, 'b', 'success')], ['a', 'b'])).toBe('green'); expect(ci([run(1, 'a', 'success')], ['a', 'b'])).toBe('waiting'); expect(ci([run(1, 'a', 'success'), run(2, 'b', null)], ['a', 'b'])).toBe('waiting'); });
  test('one red check is red at once, a skipped one too, and a second try counts', () => { expect(ci([run(1, 'a', 'failure'), run(2, 'b', null)], ['a', 'b'])).toBe('red'); expect(ci([run(1, 'a', 'skipped')], ['a'])).toBe('red'); expect(ci([run(2, 'a', 'success'), run(1, 'a', 'failure')], ['a'])).toBe('green'); });
  test('the names asked for are the jobs that the CI really has', () => {
    const yml = readFileSync('.github/workflows/ci.yml', 'utf8'), names = [...yml.matchAll(/^ {4}name: (.+)$/gm)].map(m => m[1]), screens = yml.match(/screen: \[(.+)\]/)![1].split(', ');
    expect([...cfg.ci].sort()).toEqual(names.flatMap(n => n.includes('matrix') ? screens.map(s => n.replace(/\$\{\{.*\}\}/, s)) : [n]).sort());
  });
});

test('every skill the builder starts with lies in the repository, with its licence', () => { const role = readFileSync('.claude/agents/builder.md', 'utf8'); const conductor = readFileSync('.claude/skills/factory/SKILL.md', 'utf8'); expect(readFileSync('.claude/skills/codebase-design/SKILL.md', 'utf8')).toContain('name: codebase-design'); for (const k of ['tdd', 'diagnosing-bugs']) { expect(role.split('\n---\n')[0]).toContain(`\n  - ${k}`); expect(conductor).toContain(`.claude/skills/${k}/SKILL.md`); expect(readFileSync(`.claude/skills/${k}/SKILL.md`, 'utf8')).toContain(`name: ${k}`); expect(readFileSync(`.claude/skills/${k}/LICENSE`, 'utf8')).toContain('Matt Pocock'); } });
  test('a label nobody taught it says nothing about the part of the game: the issue runs alone', () => expect(step([issue(1, 'ready P1 water', { comments: [mark('claim')] }), issue(2, 'ready P1 moonlight')]).do).toBe('wait'));
  test('nobody but the one job in the workflow gets rights, and no action can change under it', () => { const yml = readFileSync('.github/workflows/factory.yml', 'utf8'); expect(yml).toMatch(/^permissions: \{\}$/m); for (const u of yml.match(/uses: .*/g)!) expect(u).toMatch(/@[0-9a-f]{40} # v/); });
  test('the workflow refuses to run until the owner says yes, and its name says whether it has a clock', () => { const yml = readFileSync('.github/workflows/factory.yml', 'utf8'); expect(yml).toContain("if: vars.FACTORY_ON == 'yes'"); expect(/^name: Factory \(OFF\)$/m.test(yml)).toBe(!/^\s*schedule:/m.test(yml)); });
