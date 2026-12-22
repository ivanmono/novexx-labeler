import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { walk, chunk } from './contrast.js';
import { STATES } from './phase3-states.js';

// P4-01b: every Phase 3 screen in the light theme passes WCAG contrast (4.5:1 text, 3:1 large text
// and lone symbols), scrolled to the end; disabled controls are exempt. One screenshot per state.
const PARTS = 3;
test.use({ trace: 'off' }); // the findings and screenshots say it all; tracing doubles the run time

for (let i = 0; i < PARTS; i++) {
  test(`light theme: Phase 3 screens pass contrast (${i + 1}/${PARTS})`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const { failing } = await walk(page, testInfo, chunk(STATES, i, PARTS), { open, hideDev, themes: ['light'], kinds: ['text'] });
    expect(failing).toEqual({});
  });
}
