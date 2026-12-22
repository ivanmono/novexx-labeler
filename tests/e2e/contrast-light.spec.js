import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { walk, chunk, EXTRA_STATES } from './contrast.js';
import { STATES as PHASE12 } from './phase12-states.js';

// P4-01a, P4-10: every Phase 1-2 screen, with every menu and parameter list, passes WCAG text contrast
// in the light theme (4.5:1 text, 3:1 large text and lone symbols), scrolled to the end; disabled
// controls are exempt (WCAG 1.4.3). One screenshot per state for review.
const STATES = [...PHASE12, ...EXTRA_STATES];
const PARTS = 3;
test.use({ trace: 'off' }); // the findings and screenshots say it all; tracing doubles the run time

for (let i = 0; i < PARTS; i++) {
  test(`light theme: Phase 1-2 screens pass contrast (${i + 1}/${PARTS})`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const { failing } = await walk(page, testInfo, chunk(STATES, i, PARTS), { open, hideDev, themes: ['light'], kinds: ['text'] });
    expect(failing).toEqual({});
  });
}
