import { defineConfig } from '@playwright/test';
// Whole games for a release. The ordinary checks of a pull request are in playwright.config.ts.
const PORT = Number(process.env.UI_PORT ?? 4173); // another port lets two copies of the project be tested at the same time
export default defineConfig({
  testDir: 'tests/sanity', timeout: 600_000, expect: { timeout: 20_000 }, workers: Number(process.env.SANITY_WORKERS ?? 1), retries: 0, reporter: [['list']], outputDir: 'test-results/sanity-run',
  use: { baseURL: `http://localhost:${PORT}/`, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: { command: `npx vite preview --port ${PORT} --strictPort`, port: PORT, reuseExistingServer: !process.env.UI_PORT }
});
