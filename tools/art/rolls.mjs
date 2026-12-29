// Photographs each truck lying over, every 15 degrees all the way round, with its wheels hanging, so a rolled truck shows its
// real roof, side or underside. Usage: node tools/art/rolls.mjs <folder of games-redclay> <folder for raw pictures> [truck 0-3] [paint 0-3]
// Each paint is handed to rolls.py at once, because the raw pictures are large.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , game, out, only, one] = process.argv, PORT = 8124 + (+only || 0), ANGLES = Array.from({ length: 21 }, (_, i) => 30 + i * 15);
const server = spawn('node', ['tools/serve.mjs'], { cwd: game, env: { ...process.env, PORT } }); await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); page.on('pageerror', e => console.log('page:', e.message));
  for (const [cdn, file] of [['**/babylonjs@*/babylon.js', 'babylonjs/babylon.js'], ['**/jolt-physics@*/dist/*', null]]) await page.route(cdn, r => r.fulfill({ path: `${game}/node_modules/${file ?? 'jolt-physics/dist/' + r.request().url().split('/').pop()}`, contentType: 'text/javascript' }));
  await page.route('**/fonts.*/**', r => r.abort());
  await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(() => window.redclay?.stage && !document.getElementById('go').disabled, null, { timeout: 240000 });
  for (let k = 0; k < 4; k++) for (let p = 0; p < 4; p++) {
    if (only && +only !== k || one && +one !== p) continue; const dir = `${out}/${k}-${p}`; mkdirSync(dir, { recursive: true }); let id = '';
    for (const deg of ANGLES) {
      const o = await page.evaluate(async ([k, p, deg]) => {
        const st = redclay.stage, B = BABYLON, sp = Vehicles.list[k], UP = 8 * Math.PI / 180, S = 104; redclay.game.hold = true;
        if (!st.real) { st.real = st.draw; st.draw = () => { }; } const real = st.real.bind(st), base = redclay.car, h = deg * Math.PI / 360;
        const hang = a => ({ d: -(a ? sp.rear : sp.front).droop || -0.1, t: 0 });
        // turned by 180 degrees to face right, then rolled about its own length
        const c = Object.assign(Object.create(Object.getPrototypeOf(base)), base, { sp, q: [Math.sin(h) * 0, Math.cos(h), 0, 0], x: 0, y: 60, z: base.z, yaw: Math.PI, vf: 0, vx: 0, vy: 0, vz: 0, pitch: 0, roll: 0, steer: 0, ax: [hang(0), hang(1)], wh: [0, 1, 2, 3].map(() => ({ spin: 0.4, slip: 0, side: 0 })), upright: 1, brake: 0, stop: 0, dir: 1, surf: 'road' });
        c.q = [Math.sin(h), Math.cos(h), 0, 0]; // (0,1,0,0) times (0,0,sin,cos)
        const D = 12; st.look = (eye, at, lens) => { eye.set(c.x - Math.cos(UP) * D, c.y + Math.sin(UP) * D, c.z); at.set(c.x, c.y, c.z); lens.fov = 30; lens.up = null; };
        const key = k + ':' + p; if (st.shown !== key) { st.setCar(sp, sp.paints[p]); real(c, 0, 'title', 0); await st.ready(c, 'title'); st.shown = key; } real(c, 0, 'title', 0);
        const scene = st.scene, cam = scene.activeCamera, car = st.car, main = cam.outputRenderTarget, keep = m => car.meshes.includes(m), w = sp.half[1] + sp.half[2] + .7, t = 4.9, cx = (sp.half[1] - sp.half[2]) / 2;
        for (const m of scene.meshes) { m.__v = m.isVisible; m.isVisible = keep(m); m.alwaysSelectAsActiveMesh = keep(m); }
        const W = Math.ceil(w * S), H = Math.ceil(t * S), rt = new B.RenderTargetTexture('shot', { width: W * 2, height: H * 2 }, scene, { type: B.Constants.TEXTURETYPE_FLOAT, generateDepthBuffer: true, samplingMode: 1 }); rt.samples = 4;
        rt.clearColor = new B.Color4(0, 0, 0, 0); cam.outputRenderTarget = null; rt.activeCamera = cam; rt.renderList = scene.meshes.filter(keep); rt.renderParticles = false;
        cam.freezeProjectionMatrix(B.Matrix.OrthoOffCenterRH(cx - w / 2, cx + w / 2, -t / 2, t / 2, 1, 40, st.engine.isNDCHalfZRange)); cam.getViewMatrix(true); scene.updateTransformMatrix(true);
        rt.render(false); const px = await rt.readPixels(); rt.dispose(); cam.outputRenderTarget = main; for (const m of scene.meshes) m.isVisible = m.__v;
        const u = new Uint8Array(px.buffer, px.byteOffset, px.byteLength); let b = ''; for (let i = 0; i < u.length; i += 32768) b += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return { id: sp.id, W: W * 2, H: H * 2, w, h: t, cx, data: btoa(b) };
      }, [k, p, deg]);
      writeFileSync(`${dir}/${deg}.f32`, Buffer.from(o.data, 'base64')); delete o.data; writeFileSync(`${dir}/info.json`, JSON.stringify({ ...o, paint: p, angles: ANGLES })); id = o.id;
    }
    execFileSync('python3', ['tools/art/rolls.py', dir, 'public/art'], { stdio: 'inherit' }); rmSync(dir, { recursive: true }); console.log(id, 'paint', p);
  }
} finally { await browser.close(); server.kill(); }
