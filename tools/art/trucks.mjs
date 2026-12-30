// Photographs the trucks of the 3D game (our own models) exactly from their right side, one layer at a time:
// body in each paint, wheel, axles. Every layer is taken clean, three times: with all light, with the light of the sky alone, and as the
// direction each spot faces, so the game can light the truck itself and put mud where it was thrown. Usage: node tools/art/trucks.mjs <folder of games-redclay> <folder for raw pictures>
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , game, out, only] = process.argv, PORT = 8123; mkdirSync(out, { recursive: true });
const read = f => readFileSync(`${game}/web/${f}`, 'utf8'), swap = (t, a, b) => { if (!t.includes(a)) throw new Error('not found: ' + a); return t.replace(a, b); };
// The 3D game's own source with small changes: no dirt at all; no sun; or directions in place of colours
const CLEAN = swap(read('car3d.js'), 'return clamp(k*min(stick,1.),0.,1.);}', 'return 0.;}'), PASSES = { all: read('gpu.js'), sky: swap(read('gpu.js'), 'SUNC=vec3(8.2,6.53,4.39)', 'SUNC=vec3(0.)'), face: swap(read('gpu.js'), 'gl_FragColor=vec4(c,al);}`;', 'gl_FragColor=vec4(n*.5+.5,al);}`;') };
const server = spawn('node', ['tools/serve.mjs'], { cwd: game, env: { ...process.env, PORT } }); await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const pass of Object.keys(PASSES)) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); page.on('pageerror', e => console.log('page:', e.message)); page.on('console', m => m.type() === 'error' && console.log('page:', m.text()));
  for (const [cdn, file] of [['**/babylonjs@*/babylon.js', 'babylonjs/babylon.js'], ['**/jolt-physics@*/dist/*', null]]) await page.route(cdn, r => r.fulfill({ path: `${game}/node_modules/${file ?? 'jolt-physics/dist/' + r.request().url().split('/').pop()}`, contentType: 'text/javascript' }));
  await page.route('**/fonts.*/**', r => r.abort()); await page.route('**/car3d.js*', r => r.fulfill({ body: CLEAN, contentType: 'text/javascript' })); await page.route('**/gpu.js*', r => r.fulfill({ body: PASSES[pass], contentType: 'text/javascript' }));
  await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(() => window.redclay?.stage && !document.getElementById('go').disabled, null, { timeout: 240000 });
  for (let k = 0; k < 4; k++) { if (only && +only !== k) continue;
    const shots = await page.evaluate(async ([k, paints]) => {
      const st = redclay.stage, B = BABYLON, sp = Vehicles.list[k], UP = 0, S = 256; redclay.game.hold = true; const real = st.draw; let off = false; st.draw = (...a) => { if (!off) real(...a); };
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
      const body = m => mine(m) && !isWheel(m) && !carrier(m) && !onAxle(m, 0) && !onAxle(m, 1) && !link(m), mid = -sp.mid, out = {}, L = sp.half[1] + sp.half[2] + .3;
      const top = 2.45, low = -.75; // measured from the truck data's own zero
      const y0 = -sp.cg; for (let p = 0; p < paints; p++) out['body' + p] = await shoot(body, L, top - low, (sp.half[1] - sp.half[2]) / 2, y0 + (top + low) / 2, S, sp.paints[p]);
      const d = sp.tyre.od / 1000 + .06, at = i => [[sp.Lf, sp.Lr][0] , 0]; void at;
      const nearSide = [0, 1, 2, 3].filter(i => sp.wheels[i][0] > 0); // the right wheels face the camera
      const W3 = sp.track * Math.sin(UP); out.wheel = await shoot(m => mine(m) && under(m, car.wheels[nearSide[0]].s), d, d, sp.Lf, y0 + sp.axleY - W3 / Math.cos(UP), 384);
      for (const a of [0, 1]) out['axle' + a] = await shoot(m => mine(m) && (onAxle(m, a) || carrier(m) && under(m, wheelNodes[a * 2 + 1])), 1.0, 1.0, a ? -sp.Lr : sp.Lf, y0 + sp.axleY, S);
      off = false; return { id: sp.id, mid, back: 0, Lf: sp.Lf, out };
    }, [k, pass === 'face' ? 1 : 4]);
    for (const [name, o] of Object.entries(shots.out)) { writeFileSync(`${out}/${shots.id}-${name}-${pass}.f32`, Buffer.from(o.data, 'base64')); delete o.data; }
    if (pass === 'all') writeFileSync(`${out}/${shots.id}.json`, JSON.stringify(shots)); console.log(pass, shots.id, Object.keys(shots.out).join(' '));
  }
  await page.close(); }
} finally { await browser.close(); server.kill(); }
