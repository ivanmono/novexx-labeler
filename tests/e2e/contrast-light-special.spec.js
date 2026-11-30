import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { lightAudit } from './contrast.js';
import { STATES } from './phase3-states.js';

// P4-01b: every Phase 3 screen in the light theme passes WCAG contrast (4.5:1 text, 3:1 large text
// and lone symbols); disabled controls are exempt. One screenshot per state for review.
test('light theme: Phase 3 screens pass contrast', async ({ page }, testInfo) => {
  test.setTimeout(360_000);
  const report = await lightAudit(page, testInfo, STATES, { open, hideDev });
  const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
  if (process.env.AUDIT_OUT) (await import('node:fs')).writeFileSync(`${process.env.AUDIT_OUT}-${testInfo.project.name}.json`, JSON.stringify(report, null, 1));
  expect(failing).toEqual({});
});
