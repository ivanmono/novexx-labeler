import { defineConfig, devices } from '@playwright/test';

/**
 * Performance run (P4-06): `npm run test:perf`. Measures the production build, one test at a time.
 *   PERF_LABEL=before   name of the result file, test-results/perf/<label>.json (default: latest)
 *   PERF_SOAK=10        also run the machine for that many minutes (memory, storage writes)
 *   PERF_DIST=<dir>     measure an existing build instead of building (e.g. an older one, to compare)
 *   PERF_PORT=4173      port of the preview server
 *   PERF_STRICT=1       fail when a target is missed (default: report only)
 */
const chrome = {
  ...devices['Desktop Chrome'],
  hasTouch: true,
  deviceScaleFactor: 1,
  // no GPU: the closest a PC gets to a board that draws on its CPU
  launchOptions: { args: ['--disable-gpu'] },
};
const portrait = { width: 480, height: 800 };
const landscape = { width: 800, height: 480 };

const dist = process.env.PERF_DIST;
const port = process.env.PERF_PORT ?? '4173';
const url = `http://127.0.0.1:${port}`;
const preview = `npx vite preview --host 127.0.0.1 --strictPort --port ${port}`;

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: 'perf.spec.js',
  outputDir: 'test-results/perf-artifacts',
  workers: 1,
  retries: 0,
  timeout: 10 * 60_000,
  reporter: [['list']],
  use: { baseURL: url, ...chrome },
  projects: [
    { name: 'portrait', use: { viewport: portrait } },
    { name: 'landscape', use: { viewport: landscape } },
  ],
  webServer: {
    command: dist ? `${preview} --outDir "${dist}"` : `npm run build && ${preview}`,
    url,
    reuseExistingServer: false, // never measure an old build
    timeout: 120_000,
  },
});
