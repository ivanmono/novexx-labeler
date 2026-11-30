import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { landscapeWalk } from './layout.js';
import { STATES as PHASE12 } from './phase12-states.js';
import { STATES as PHASE3 } from './phase3-states.js';

// P4-03: every screen in German loses no content — nothing cut off, spilled, off-screen or covered —
// in portrait and landscape (LH; RH and the 180° variants share its layout, see P4-02a/b).
// One screenshot per state for review.
const STATES = [...PHASE12, ...PHASE3];

test('German: every screen loses no content', async ({ page }, testInfo) => {
  test.setTimeout(900_000);
  const orientations = testInfo.project.name === 'portrait' ? ['portrait'] : ['landscape-lh'];
  const report = await landscapeWalk(page, testInfo, STATES, { open, hideDev, orientations, lang: 'de' });
  const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
  expect(failing).toEqual({});
});

// portrait had no walk before: English too (landscape English is covered by the P4-02 walks)
test('English portrait: every screen loses no content', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'portrait', 'the landscape walks cover English in landscape');
  test.setTimeout(900_000);
  const report = await landscapeWalk(page, testInfo, STATES, { open, hideDev, orientations: ['portrait'], lang: 'en' });
  const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
  expect(failing).toEqual({});
});
