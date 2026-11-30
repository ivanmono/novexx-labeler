import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { landscapeWalk } from './layout.js';
import { STATES as PHASE3 } from './phase3-states.js';

// P4-02b: every Phase 3 screen, plus toasts, modals and sheets, in both landscape layouts and their
// 180° variants loses no content (nothing cut off, off-screen or covered). One screenshot per state.
const STATES = [
  ...PHASE3,
  ['toast-ok', 'screen/selectformat', 2, async (p) => p.evaluate(() => window.__hmi.ctx.toast.ok('Format "bottle-330ml" loaded'))],
  ['toast-reject-long', 'screen/backup', 2, async (p) => p.evaluate(() => window.__hmi.ctx.toast.reject('The USB stick was removed while the backup was being written; plug it in again and retry'))],
  ['toast-landscape-pw', 'screen/usermanage', 1, async (p) => { await p.locator('[data-action="changePassword"]').click(); await p.locator('[data-keys] [data-key="↵"]').click(); }],
  ['l4-secure-service', 'screen/service', 4],
];

test('landscape: Phase 3 screens, toasts and sheets lose no content in LH, RH and 180°', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'landscape', 'landscape layouts need the 800 × 480 viewport');
  test.setTimeout(900_000);
  const report = await landscapeWalk(page, testInfo, STATES, { open, hideDev });
  const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
  expect(failing).toEqual({});
});
