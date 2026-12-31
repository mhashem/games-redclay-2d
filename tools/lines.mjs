// Puts the notes of the browser tests together and holds the level: no line of the view may go without running in some test, and at least
// 95% of all statements must have run. (A line here often holds several statements, so both are looked at.)
import { CoverageReport } from 'monocart-coverage-reports';
import { appendFileSync, readdirSync } from 'node:fs';
const STATEMENTS = 95; let never = 0;
const r = await new CoverageReport({ name: 'Lines run by the browser tests', outputDir: 'coverage/ui', reports: [['console-details', {}], ['json-summary', {}]], entryFilter: { '**/assets/index-*.js': true, '**/assets/main-*.js': true, '**/assets/preload-helper-*.js': true, '**/*': false }, sourceFilter: { '**/src/view/*.ts': true, '**/*': false } }).generate();
if (!r?.files?.length) { console.error('No notes found. Run the browser tests with COVER=1 on a build with source maps.'); process.exit(1); }
// A file that is missing from the notes would pass unseen
const seen = r.files.map(f => f.sourcePath.split('/').pop()), unseen = readdirSync('src/view').filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts') && !seen.includes(f));
if (unseen.length) { console.error(`No notes about ${unseen.join(', ')}. Did the build put them into another file?`); process.exit(1); }
const { statements } = r.summary; for (const f of r.files) never += Object.values(f.data?.lines ?? {}).filter(n => n === 0).length;
const text = `Lines of src/view that never ran in a browser test: ${never}. Statements that ran: ${statements.pct}%.`; console.log(text); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
for (const f of r.files) { const missed = Object.entries(f.data?.lines ?? {}).filter(([, n]) => n === 0).map(([l]) => l); if (missed.length) console.log(`  ${f.sourcePath}: never ran line ${missed.join(', ')}`); }
if (never || statements.pct < STATEMENTS) { console.error(`Too little: no line may be left out, and ${STATEMENTS}% of the statements are asked for.`); process.exit(1); }
