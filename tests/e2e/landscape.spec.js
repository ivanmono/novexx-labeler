import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { landscapeWalk } from './layout.js';
import { STATES } from './phase12-states.js';

// P4-02a: every Phase 1-2 screen in both landscape layouts and their 180° variants loses no content:
// no text cut off, off-screen or covered (scroll areas are fine). One screenshot per state for review.

test('landscape: Phase 1-2 screens lose no content in LH, RH and 180°', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'landscape', 'landscape layouts need the 800 × 480 viewport');
  test.setTimeout(600_000);
  const report = await landscapeWalk(page, testInfo, STATES, { open, hideDev });
  const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
  expect(failing).toEqual({});
});
