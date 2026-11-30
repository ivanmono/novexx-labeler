import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { lightAudit } from './contrast.js';

// P4-01a: every Phase 1-2 screen in the light theme passes WCAG contrast (4.5:1 text, 3:1 large text
// and lone symbols); disabled controls are exempt (WCAG 1.4.3). One screenshot per state for review.
const STATES = [
  ['home-ready', 'home', 0],
  ['home-run', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'run'))],
  ['home-warning', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'warning'))],
  ['home-alarm', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'alarm'))],
  ['login-list', 'login', 0],
  ['login-pw', 'login', 0, async (p) => p.locator('[data-action="pick"]').first().click()],
  ['user', 'user', 3],
  ['menu-root', 'screen/root', 3],
  ['menu-settings', 'screen/settings', 3],
  ['menu-service', 'screen/service', 3],
  ['menu-locked', 'screen/root', 1],
  ['list-label', 'screen/label', 3],
  ['list-speed', 'screen/speed', 3],
  ['list-hmi', 'screen/hmi', 3],
  ['list-network', 'screen/network', 3],
  ['list-locked', 'screen/hmi', 1],
  ['favourites', 'screen/favourites', 3, async (p) => p.evaluate(() => { window.__hmi.ctx.toggleFavourite(117); window.__hmi.ctx.toggleFavourite(122); window.__hmi.go('screen/root'); window.__hmi.go('screen/favourites'); })],
  ['edit-numeric', 'screen/label', 3, async (p) => p.locator('[data-row="117"]').click()],
  ['edit-select', 'screen/speed', 3, async (p) => p.locator('[data-row="118"]').click()],
  ['edit-text', 'screen/hmi', 3, async (p) => p.locator('[data-row="600"]').click()],
  ['edit-slider', 'screen/speed', 3, async (p) => p.locator('[data-row="122"]').click()],
  ['edit-date', 'screen/hmi', 3, async (p) => p.locator('[data-row="701"]').click()],
  ['help', 'screen/label', 3, async (p) => p.locator('[data-help-for="117"]').click()],
  ['confirm', 'screen/label', 3, async (p) => p.locator('[data-row="802"]').click()],
  ['toast-reject', 'screen/hmi', 1, async (p) => p.evaluate(() => window.__hmi.ctx.toast.reject('Needs access level 3'))],
];

test('light theme: Phase 1-2 screens pass contrast', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const report = await lightAudit(page, testInfo, STATES, { open, hideDev });
  const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
  expect(failing).toEqual({});
});
