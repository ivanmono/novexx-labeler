import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { walk, chunk, EXTRA_STATES } from './contrast.js';
import { STATES as PHASE12 } from './phase12-states.js';
import { STATES as PHASE3 } from './phase3-states.js';

// P4-10: text contrast in the dark theme (the default) on every screen state, scrolled to the end
// (4.5:1 text, 3:1 large text and lone symbols); disabled controls are exempt (WCAG 1.4.3).
const STATES = [...PHASE12, ...EXTRA_STATES, ...PHASE3];
const PARTS = 5;
test.use({ trace: 'off' }); // the findings and screenshots say it all; tracing doubles the run time

for (let i = 0; i < PARTS; i++) {
  test(`dark theme: text passes contrast (${i + 1}/${PARTS})`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const { failing, counts } = await walk(page, testInfo, chunk(STATES, i, PARTS), { open, hideDev, themes: ['dark'], kinds: ['text'] });
    expect(counts.text).toBeGreaterThan(100);
    expect(failing).toEqual({});
  });
}
