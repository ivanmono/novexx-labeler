import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { landscapeWalk, LANDSCAPES, chunk } from './layout.js';
import { STATES } from './phase12-states.js';

// P4-02a: every Phase 1-2 screen in both landscape layouts and their 180° variants loses no content:
// no text cut off, off-screen or covered (scroll areas are fine). One screenshot per state for review.
const PARTS = 2;
test.use({ trace: 'off' }); // the findings and screenshots say it all; tracing doubles the run time

for (const orientation of LANDSCAPES)
  for (let i = 0; i < PARTS; i++)
    test(`${orientation}: Phase 1-2 screens lose no content (${i + 1}/${PARTS})`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'landscape', 'landscape layouts need the 800 × 480 viewport');
      test.setTimeout(240_000);
      const report = await landscapeWalk(page, testInfo, chunk(STATES, i, PARTS), { open, hideDev, orientations: [orientation] });
      const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
      expect(failing).toEqual({});
    });
