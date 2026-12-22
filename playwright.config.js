// UI tests in a real browser (tests/e2e): npm run test:ui. Builds its own copy of the site, with
// synchronisation switched on; the tests answer the requests to the sync server themselves.
import { defineConfig } from '@playwright/test';

const PORT = 4179;
const OUT = 'node_modules/.e2e-dist';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  outputDir: 'node_modules/.e2e-results',
  use: { baseURL: `http://localhost:${PORT}/`, locale: 'nl-NL', serviceWorkers: 'block' },
  projects: [
    { name: 'phone', use: { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npx vite build --outDir ${OUT} && npx vite preview --outDir ${OUT} --port ${PORT} --strictPort`,
    env: { VITE_SYNC_URL: 'https://sync.example/' },
    url: `http://localhost:${PORT}/`,
    timeout: 60_000,
  },
});
