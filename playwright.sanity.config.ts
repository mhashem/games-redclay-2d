import { defineConfig } from '@playwright/test';
// Whole games for a release. The ordinary checks of a pull request are in playwright.config.ts.
export default defineConfig({
  testDir: 'tests/sanity', timeout: 600_000, expect: { timeout: 20_000 }, workers: Number(process.env.SANITY_WORKERS ?? 1), retries: 0, reporter: [['list']], outputDir: 'test-results/sanity-run',
  use: { baseURL: 'http://localhost:4173/', launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: true }
});
