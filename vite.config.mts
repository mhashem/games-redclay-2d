import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

// course2d.js and driver2d.js must stay byte for byte as they came, and they end with a CommonJS export.
// This adds the modern export on the way in, so neither file has to be touched.
const names: Record<string, string> = { 'course2d.js': 'course, noise, smooth, lerp, clamp, rng', 'driver2d.js': 'driver' };
const untouched = (): Plugin => ({
  name: 'untouched-files',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0].split('/').pop() ?? '';
    return names[file] ? { code: `${code.replace(/^if \(typeof module === 'object'\).*$/m, '')}\nexport { ${names[file]} };`, map: null } : null;
  }
});

export default defineConfig({
  base: './',
  plugins: [untouched()],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 180_000, reporters: ['default'],
    // `npm run cover`: every line of the simulation, the mud, the dust and the lumps has to run in a test. The drawing is measured in the browser, `npm run cover:ui`
    coverage: { provider: 'v8', include: ['src/sim/**/*.ts', 'src/view/mud.ts', 'src/view/dust.ts', 'src/view/lumps.ts'], exclude: ['**/*.d.ts'], reporter: ['text'], reportsDirectory: 'coverage/sim', thresholds: { lines: 100, statements: 98 } } }
});
