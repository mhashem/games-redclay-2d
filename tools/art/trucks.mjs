// Photographs the trucks of the 3D game (our own models) exactly from their right side, one layer at a time:
// body in each paint, wheel, axles. Every layer is taken clean, three times: with all light, with the light of the sky alone, and as the
// direction each spot faces, so the game can light the truck itself and put mud where it was thrown.
// The trucks of src/data/own-trucks.json are not in the 3D game: their bodies and wheels (clash.js, clash-wheels.js) are put into its page here.
// Usage: node tools/art/trucks.mjs <folder of games-redclay> <folder for raw pictures> [names of trucks, all if left out]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , game, out, ...only] = process.argv, PORT = 8123; mkdirSync(out, { recursive: true });
const read = f => readFileSync(`${game}/web/${f}`, 'utf8'), swap = (t, a, b) => { if (!t.includes(a)) throw new Error('not found: ' + a); return t.replace(a, b); };
// The 3D game's own source with small changes: no dirt at all; no sun; or directions in place of colours
const here = f => readFileSync(new URL(f, import.meta.url), 'utf8'), own = JSON.parse(here('../../src/data/own-trucks.json')), houses = JSON.parse(here('../../src/data/housings.json')), [, tread, rim] = here('clash-wheels.js').split(/\/\/--(?:tread|rim)\n/);
// What only the drawing needs: height of the spare wheel's middle, and how far its middle lies inside the outermost point
const ART = { clash: { spare: .614, proud: .156 }, clashcage: { open: true } };
const OWN = `const own = ${JSON.stringify(own)}.map(o => ({ ...o, ...${JSON.stringify(ART)}[o.id], at: true, over: o.half[2] - o.Lr, fore: o.half[1] - o.Lf, belly: Math.min(...o.hull.map(p => p[1])), torque: curve(o.torque), front: { ...o.front, rc: .1, arm: .44, pull: -.24, diff: ${JSON.stringify(houses)}[o.id].front }, rear: { ...o.rear, rc: .1, arm: .44, pull: -.24, diff: ${JSON.stringify(houses)}[o.id].rear }, steer: .58, drag: 1, medals: o.medals2D, specs: [['', ''], ['', ''], ['', ''], ['', '']], hull: o.hull.flatMap(p => [[-.8, p[1], -p[0]], [.8, p[1], -p[0]]]) }));\n  `;
const VEHICLES = swap(swap(swap(read('vehicles.js'), 'const all = [ridge, atlas, mesa, clay, atlasStock, mesaStock];', OWN + 'const all = [ridge, atlas, mesa, clay, atlasStock, mesaStock, ...own];'), 'root.Vehicles = {', 'root.Vehicles = { ...Object.fromEntries(own.map(o => [o.id, o])),'), 'list: [ridge, atlas, mesa, clay]', 'list: [ridge, atlas, mesa, clay, ...own]');
const BODIES = swap(read('bodies.js'), '({ clay: wagon, ridge: pickup, atlas, mesa })[sp.id]();', here('clash.js') + '\n  ({ clay: wagon, ridge: pickup, atlas, mesa, clash, clashcage: clash })[sp.id]();');
let car = read('car3d.js'); for (const [a, b] of [["SIZES = ['ridge', 'atlas', 'mesa', 'clay']", "SIZES = ['ridge', 'atlas', 'mesa', 'clay', 'clash', 'clashcage']"], ['tyre: [0, 384, 2048, 72] }', 'tyre: [0, 384, 2048, 72], clash: [0, 900, 512, 96] }'], ["g.fillStyle = '#bdbbb2'; SIZES", "g.font = '400 92px \"Saira Stencil One\", Impact, sans-serif'; g.lineWidth = 14; g.lineJoin = 'round'; g.strokeStyle = '#191a1a'; g.strokeText('CLASH', 256, 952); g.fillStyle = '#d9dad4'; g.fillText('CLASH', 256, 952); g.fillStyle = '#bdbbb2'; SIZES"],
  ["g.fillText('RED CLAY  M/T', 512, y)", "if (Vehicles[id].at) { const mud = Vehicles[id].open, raise = (s, x, size, w) => { g.font = f(size, w); for (const [dx, dy, c] of [[3, 4, '#000000'], [-2, -2.5, '#2c2a26'], [0, 0, '#0b0a09']]) { g.fillStyle = c; g.fillText(s, x + dx, y + dy); } }; raise(mud ? 'MUD CLASH' : 'CLASH TRAIL', 512, mud ? 74 : 70, 700); raise(mud ? 'RED CLAY  M/T' : 'RED CLAY  A/T', 1560, mud ? 64 : 62, 700); raise(Vehicles[id].tyre.size + (mud ? '  LT' : '  LT  3PMS'), 1050, 34, 600); raise(mud ? 'BEADLOCK  35 PSI MAX' : 'RADIAL  TUBELESS', 40, 30, 600); g.fillStyle = '#bdbbb2'; return; } g.fillText('RED CLAY  M/T', 512, y)"],
  ['const n = Math.round(Ro * G.TAU / (T.bead ? .128 : .108))', `if (sp.at) ${tread} const n = sp.at ? 0 : Math.round(Ro * G.TAU / (T.bead ? .128 : .108))`], ["const w = Ws / 2 * .80, R = r0; if (sp.id === 'ridge') {", rim + "if (sp.id === 'ridge') {"]]) car = swap(car, a, b);
car = swap(swap(swap(car, 'driver, hook, shackle }, sp); flush(body);', "driver, hook, shackle, under: () => flush(body).forEach(m => { m.metadata.under = true; }) }, sp); flush(body);"), 'const MATS = {', "const MATS = { liner: ['#4a4843', .80, .05, 0, .9, 8], raw: ['#a3a5a4', .52, .22, 0, .9, 8], lug: ['#383633', .62, 0, 0, 1.2, 6], lugtop: ['#4a4743', .55, 0, 0, 1.2, 6], dust: ['#33261b', .98, 0, 0, 1.2, 6],"), 'Rb = Ro - .017;', 'Rb = Ro - (sp.at ? sp.open ? .029 : .021 : .017);');
const CLEAN = swap(car, 'return clamp(k*min(stick,1.),0.,1.);}', 'return 0.;}'), PASSES = { all: read('gpu.js'), sky: swap(read('gpu.js'), 'SUNC=vec3(8.2,6.53,4.39)', 'SUNC=vec3(0.)'), face: swap(read('gpu.js'), 'gl_FragColor=vec4(c,al);}`;', 'gl_FragColor=vec4(n*.5+.5,al);}`;') };
const face = (name, file, weight) => `@font-face{font-family:'${name}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(new URL(`../../node_modules/@fontsource/${file}`, import.meta.url)).toString('base64')})}`;
const FONTS = [500, 600, 700].map(w => face('Saira Condensed', `saira-condensed/files/saira-condensed-latin-${w}-normal.woff2`, w)).join('') + face('Saira Stencil One', 'saira-stencil-one/files/saira-stencil-one-latin-400-normal.woff2', 400);
const server = spawn('node', ['tools/serve.mjs'], { cwd: game, env: { ...process.env, PORT } }); await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const pass of Object.keys(PASSES)) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); page.on('pageerror', e => console.log('page:', e.message)); page.on('console', m => m.type() === 'error' && console.log('page:', m.text()));
  for (const [cdn, file] of [['**/babylonjs@*/babylon.js', 'babylonjs/babylon.js'], ['**/jolt-physics@*/dist/*', null]]) await page.route(cdn, r => r.fulfill({ path: `${game}/node_modules/${file ?? 'jolt-physics/dist/' + r.request().url().split('/').pop()}`, contentType: 'text/javascript' }));
  await page.route('**/fonts.*/**', r => r.fulfill({ body: FONTS, contentType: 'text/css' })); await page.route('**/car3d.js*', r => r.fulfill({ body: CLEAN, contentType: 'text/javascript' })); await page.route('**/bodies.js*', r => r.fulfill({ body: BODIES, contentType: 'text/javascript' })); await page.route('**/vehicles.js*', r => r.fulfill({ body: VEHICLES, contentType: 'text/javascript' })); await page.route('**/gpu.js*', r => r.fulfill({ body: PASSES[pass], contentType: 'text/javascript' }));
  await page.goto(`http://localhost:${PORT}/`); await page.evaluate(() => Promise.all(['700 60px "Saira Condensed"', '600 40px "Saira Condensed"', '400 92px "Saira Stencil One"'].map(f => document.fonts.load(f)))); await page.waitForFunction(() => window.redclay?.stage && !document.getElementById('go').disabled, null, { timeout: 240000 });
  const ids = await page.evaluate(() => Vehicles.list.map(v => v.id)); for (const id of ids) { if (only.length && !only.includes(id)) continue;
    const count = pass === 'face' ? 1 : await page.evaluate(id => Vehicles[id].paints.length, id), all = { out: {} }; for (let from = 0; from < count; from += 3) { // three paints at a time: more would not fit through at once
    const shots = await page.evaluate(async ([id, from, to]) => {
      const st = redclay.stage, B = BABYLON, sp = Vehicles[id], UP = 0, S = 256; redclay.game.hold = true; const real = st.draw; let off = false; st.draw = (...a) => { if (!off) real(...a); };
      st.setCar(sp, sp.paints[0]); const base = redclay.car, c = Object.assign(Object.create(Object.getPrototypeOf(base)), base, { sp, q: [0, 1, 0, 0], x: 0, y: 60, z: base.z, yaw: Math.PI, vf: 0, vx: 0, vy: 0, vz: 0, pitch: 0, roll: 0, steer: 0, ax: [{ d: 0, t: 0 }, { d: 0, t: 0 }], wh: [0, 1, 2, 3].map(() => ({ spin: 0, slip: 0, side: 0 })), upright: 1, brake: 0, stop: 0, dir: 1, surf: 'road' });
      off = true; const D = 12; st.look = (eye, at, lens) => { eye.set(c.x - Math.cos(UP) * D, c.y + Math.sin(UP) * D, c.z); at.set(c.x, c.y, c.z); lens.fov = 30; lens.up = null; };
      real(c, 0, 'title', 0); await st.ready(c, 'title'); real(c, 0, 'title', 0);
      const scene = st.scene, cam = scene.activeCamera, car = st.car, under = (m, n) => { for (; m; m = m.parent) if (m === n) return true; return false; }, main = cam.outputRenderTarget;
      const shoot = async (keep, w, h, cx, cy, scale, paint) => { // cx, cy: middle of the picture, from the truck's place (forward, up)
        if (paint) { st.setCar(sp, paint); real(c, 0, 'title', 0); }
        for (const m of scene.meshes) { m.__v ??= m.isVisible; m.isVisible = keep(m); m.alwaysSelectAsActiveMesh = keep(m); }
        const W = Math.ceil(w * scale), H = Math.ceil(h * scale), rt = new B.RenderTargetTexture('shot', { width: W * 2, height: H * 2 }, scene, { type: B.Constants.TEXTURETYPE_FLOAT, generateDepthBuffer: true, samplingMode: 1 }); rt.samples = 4;
        rt.clearColor = new B.Color4(0, 0, 0, 0); cam.outputRenderTarget = null; rt.activeCamera = cam; rt.renderList = scene.meshes.filter(keep); rt.renderParticles = false;
        const y = cy * Math.cos(UP); cam.freezeProjectionMatrix(B.Matrix.OrthoOffCenterRH(cx - w / 2, cx + w / 2, y - h / 2, y + h / 2, 1, 40, st.engine.isNDCHalfZRange)); cam.getViewMatrix(true); scene.updateTransformMatrix(true);
        rt.render(false); const px = await rt.readPixels(); rt.dispose(); cam.outputRenderTarget = main; for (const m of scene.meshes) { m.isVisible = m.__v; }
        const f = new Float32Array(px.buffer, px.byteOffset, px.byteLength / 4); let b = ''; const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); for (let i = 0; i < u.length; i += 32768) b += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return { W: W * 2, H: H * 2, w, h, cx, cy, data: btoa(b) };
      };
      const mine = m => car.meshes.includes(m), wheelNodes = car.wheels.map(o => o.h), axleOf = i => car.wheels[i].h.parent, live = [!sp.front.ifs, !sp.rear.ifs], isWheel = m => car.wheels.some(o => under(m, o.s)), carrier = m => wheelNodes.some(n => under(m, n)) && !isWheel(m), onAxle = (m, a) => live[a] && under(m, axleOf(a * 2)) && !isWheel(m), link = m => m.parent === car.body && m.rotationQuaternion;
      const well = m => mine(m) && !!m.metadata?.under, body = m => mine(m) && !well(m) && !isWheel(m) && !carrier(m) && !onAxle(m, 0) && !onAxle(m, 1) && !link(m), mid = -sp.mid, out = {}, L = sp.half[1] + sp.half[2] + .3;
      const top = 2.45, low = -.75; // measured from the truck data's own zero
      const y0 = -sp.cg; for (let p = from; p < to; p++) out['body' + p] = await shoot(body, L, top - low, (sp.half[1] - sp.half[2]) / 2, y0 + (top + low) / 2, S, sp.paints[p]);
      const d = sp.tyre.od / 1000 + .06, at = i => [[sp.Lf, sp.Lr][0] , 0]; void at;
      if (from) { off = false; st.draw = real; return { out }; } const nearSide = [0, 1, 2, 3].filter(i => sp.wheels[i][0] > 0); // the right wheels face the camera
      const W3 = sp.track * Math.sin(UP); out.wheel = await shoot(m => mine(m) && under(m, car.wheels[nearSide[0]].s), d, d, sp.Lf, y0 + sp.axleY - W3 / Math.cos(UP), 384);
      if (car.meshes.some(well)) out.well = await shoot(well, L, top - low, (sp.half[1] - sp.half[2]) / 2, y0 + (top + low) / 2, S);
      for (const a of [0, 1]) out['axle' + a] = await shoot(m => mine(m) && (onAxle(m, a) || carrier(m) && under(m, wheelNodes[a * 2 + 1])), 1.0, 1.0, a ? -sp.Lr : sp.Lf, y0 + sp.axleY, S);
      off = false; st.draw = real; return { id: sp.id, mid, back: 0, Lf: sp.Lf, out };
    }, [id, from, Math.min(count, from + 3)]);
    for (const [name, o] of Object.entries(shots.out)) { writeFileSync(`${out}/${id}-${name}-${pass}.f32`, Buffer.from(o.data, 'base64')); delete o.data; } Object.assign(all.out, shots.out); Object.assign(all, { ...shots, out: all.out }); }
    if (pass === 'all') writeFileSync(`${out}/${id}.json`, JSON.stringify(all)); console.log(pass, id, Object.keys(all.out).join(' '));
  }
  await page.close(); }
} finally { await browser.close(); server.kill(); }
