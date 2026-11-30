import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { auditLayout } from './layout.js';
import { readFileSync } from 'node:fs';

const tree = JSON.parse(readFileSync(new URL('../../src/data/menu-tree.json', import.meta.url), 'utf8'));

// P4-02a: every Phase 1-2 screen in both landscape layouts and their 180° variants loses no content:
// no text cut off, off-screen or covered (scroll areas are fine). One screenshot per state for review.
const ORIENTATIONS = ['landscape-lh', 'landscape-rh', 'landscape-lh-flipped', 'landscape-rh-flipped'];

const nodes = [];
const walk = (n) => {
  nodes.push(n);
  (n.children ?? []).forEach(walk);
};
walk(tree);
const MENUS = nodes.filter((n) => n.kind === 'menu').map((n) => n.id);
const LISTS = nodes.filter((n) => n.kind === 'list' || n.kind === 'placeholder').map((n) => n.id);

const STATES = [
  ['home-ready', 'home', 0],
  ['home-run', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'run'))],
  ['home-alarm', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'alarm'))],
  ['home-l4', 'home', 4],
  ['login-list', 'login', 0],
  ['login-pw', 'login', 0, async (p) => p.locator('[data-action="pick"]').first().click()],
  ['user', 'user', 3],
  ['user-l4', 'user', 4],
  ...MENUS.map((id) => [`menu-${id}`, `screen/${id}`, 4]),
  ['menu-locked', 'screen/root', 1],
  ...LISTS.map((id) => [`list-${id}`, `screen/${id}`, 4]),
  ['list-locked', 'screen/hmi', 1],
  ['favourites', 'screen/favourites', 3, async (p) => p.evaluate(() => { window.__hmi.store.replace('favourites', [117, 122]); window.__hmi.go('screen/root'); window.__hmi.go('screen/favourites'); })],
  ['edit-numeric', 'screen/label', 3, async (p) => p.locator('[data-row="117"]').click()],
  ['edit-select', 'screen/speed', 3, async (p) => p.locator('[data-row="118"]').click()],
  ['edit-text', 'screen/hmi', 3, async (p) => p.locator('[data-row="600"]').click()],
  ['edit-ip', 'screen/network', 3, async (p) => p.locator('[data-row="108"]').click()],
  ['edit-slider', 'screen/speed', 3, async (p) => p.locator('[data-row="122"]').click()],
  ['edit-date', 'screen/hmi', 3, async (p) => p.locator('[data-row="701"]').click()],
  ['help', 'screen/label', 3, async (p) => p.locator('[data-help-for="117"]').click()],
  ['confirm', 'screen/label', 3, async (p) => p.locator('[data-row="802"]').click()],
];

test('landscape: Phase 1-2 screens lose no content in LH, RH and 180°', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'landscape', 'landscape layouts need the 800 × 480 viewport');
  test.setTimeout(600_000);
  page.setDefaultTimeout(5000);
  const report = {};
  for (const orientation of ORIENTATIONS) {
    for (const [name, route, level, step] of STATES) {
      const key = `${name}--${orientation}`;
      await page.goto('about:blank');
      await open(page, route, { level, orientation });
      await hideDev(page);
      if (step) await step(page).catch((e) => (report[`${key}-error`] = String(e).slice(0, 160)));
      await page.waitForTimeout(300);
      report[key] = await auditLayout(page);
      await page.screenshot({ path: testInfo.outputPath(`${key}.png`) });
    }
  }
  if (process.env.AUDIT_OUT) (await import('node:fs')).writeFileSync(process.env.AUDIT_OUT, JSON.stringify(report, null, 1));
  const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
  expect(failing).toEqual({});
});
