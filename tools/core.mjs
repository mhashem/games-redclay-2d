// Builds the physics (core/, Rust) to WebAssembly and packs it into src/sim/core.gen.ts. `npm run core`; also runs before dev, build and test.
// Skips the work when nothing in core/ has changed since. The file is not kept in git: whoever builds the game builds this too.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname, core = join(root, 'core'), out = join(root, 'src/sim/core.gen.ts'), target = 'wasm32-unknown-unknown';
const sources = ['Cargo.toml', 'Cargo.lock', ...readdirSync(join(core, 'src')).sort().map(f => `src/${f}`)].filter(f => existsSync(join(core, f)));
const stamp = createHash('sha256').update([...sources.map(f => join(core, f)), join(root, 'rust-toolchain.toml'), join(root, 'tools/core.mjs')].map(f => f.slice(root.length) + readFileSync(f, 'utf8')).join('\0')).digest('hex').slice(0, 16);
if (existsSync(out) && readFileSync(out, 'utf8').includes(stamp)) process.exit(0);

const run = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: core, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }).toString();
const args = ['rustc', '--lib', '--crate-type', 'cdylib', '--release', '--locked', '--target', target], ready = () => existsSync(run('rustc', ['--print', 'target-libdir', '--target', target]).trim());
// Where the ready-made library for WebAssembly cannot be downloaded, build it from the sources of Rust (component rust-src)
if (ready()) run('cargo', args); else run('cargo', [...args, '-Zbuild-std=std,panic_abort'], { RUSTC_BOOTSTRAP: '1' });
const wasm = readFileSync(join(core, 'target', target, 'release/redclay_core.wasm'));
writeFileSync(out, `// Made by tools/core.mjs from core/. Do not edit. ${stamp}\nexport const WASM = '${wasm.toString('base64')}';\n`);
console.log(`core: ${(wasm.length / 1024).toFixed(0)} KB`);
