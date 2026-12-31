// Project rules a type checker cannot see. Part of the CI gate.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const bad = [];
// Files that came with the specification and must stay byte for byte the same
const SAME = {
  'src/sim/course2d.js': '376b6c8a405b5f15ef579882fad7a70230326e10af9dc18a6c50bc95fbd90f4d',
  'src/data/trucks.json': '4c901a975a00b7ef9cfc1046b83aed25f5cfca5ad008fb9c2a15ac35f596c8c3',
  'tests/driver2d.js': 'd0ecd9190a9c0abf45d271fbb1c9fd655285c098a7c8fcaa5b0e90fc32462a15'
};
for (const [f, want] of Object.entries(SAME)) if (createHash('sha256').update(readFileSync(f)).digest('hex') !== want) bad.push(`${f} was changed. It is part of the specification.`);

const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const f of walk('src/sim').filter(f => /\.ts$/.test(f) && !/\.d\.ts$/.test(f))) {
  const t = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
  if (/from\s+['"][^'"]*(view|pixi)/.test(t)) bad.push(`${f} imports drawing code. The simulation must run in Node.`);
  if (/\b(document|window|navigator|localStorage|requestAnimationFrame|performance)\b/.test(t)) bad.push(`${f} touches the page.`);
  if (/Math\.random|Date\.now/.test(t)) bad.push(`${f} is not repeatable: it uses chance or the clock.`);
}
for (const f of walk('core/src')) {
  const t = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
  if (/\.(a?(sin|cos|tan)h?|atan2|pow[fi]|exp(2|_m1)?|ln|log\w*|hypot|cbrt|mul_add)\(/.test(t)) bad.push(`${f} uses the machine's own maths. Take it from math.rs, so a drive is the same to the last bit everywhere.`);
  if (/std::(time|fs|net|thread::spawn)|\brand\b|HashMap/.test(t)) bad.push(`${f} is not repeatable: it uses chance, the clock or an order that changes.`);
}
const brand = /toyota|tacoma|land ?cruiser|4runner|lexus|\bjeep\b|\bford (?:motor|bronco|ranger)|nissan|mitsubishi/i;
for (const f of [...walk('src'), ...walk('core/src'), 'index.html'].filter(f => { try { return /\.(ts|js|rs|json|html|css|svg)$/.test(f) && statSync(f); } catch { return false; } })) if (brand.test(readFileSync(f, 'utf8'))) bad.push(`${f} names a car maker or model.`);

if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('Project rules hold.');
