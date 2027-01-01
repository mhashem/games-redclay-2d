import { defineConfig } from '@playwright/test';
// The six screens of the specification, and the low strip a phone has left inside the Claude app. The upright and small ones are played by touch, the rest by keyboard.
const screens: [string, number, number, boolean][] = [['phone-upright', 390, 844, true], ['phone', 844, 390, true], ['in-app-phone', 750, 312, true], ['small-phone', 667, 375, true], ['tablet', 768, 1024, true], ['laptop', 1280, 720, false], ['desktop', 1920, 1080, false]];
const PORT = Number(process.env.UI_PORT ?? 4173); // another port lets two copies of the project be tested at the same time
export default defineConfig({
  testDir: 'tests/ui', timeout: 240_000, expect: { timeout: 20_000 }, workers: 1, retries: 0, reporter: [['list']], outputDir: 'test-results/run',
  use: { baseURL: `http://localhost:${PORT}/`, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: { command: `npx vite preview --port ${PORT} --strictPort`, port: PORT, reuseExistingServer: !process.env.UI_PORT },
  projects: screens.map(([name, width, height, touch]) => ({ name, use: { viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 } }))
});
