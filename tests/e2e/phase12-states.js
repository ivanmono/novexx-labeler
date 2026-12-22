import { readFileSync } from 'node:fs';

/**
 * The Phase 1-2 screens in their notable states: start-up, stand-by, home, log-in, every menu and
 * parameter list from the menu tree, the editors, pickers, help and confirmation. Shared by the
 * landscape walk (P4-02a), the German and portrait walks (P4-03, P4-11) and the contrast audits
 * (P4-10). Each entry: [name, route, level, step?]; a step waits for the state it is named after,
 * so a state that is not reached fails the walk.
 */
const tree = JSON.parse(readFileSync(new URL('../../src/data/menu-tree.json', import.meta.url), 'utf8'));


const nodes = [];
const walk = (n) => {
  nodes.push(n);
  (n.children ?? []).forEach(walk);
};
walk(tree);
const MENUS = nodes.filter((n) => n.kind === 'menu').map((n) => n.id);
const LISTS = nodes.filter((n) => n.kind === 'list' || n.kind === 'placeholder').map((n) => n.id);

// start-up is not running under ?nosplash: put the machine back into the moment to look at
const startup = (machine) => async (p) => {
  await p.evaluate((m) => {
    window.__hmi.store.set('machine', { booted: false, bootLong: false, bootError: null, ...m });
    window.__hmi.go('startup');
  }, machine);
  await p.waitForSelector('[data-startup]');
};
const openRow = (pid, shows) => async (p) => {
  await p.locator(`[data-row="${pid}"]`).click();
  await p.waitForSelector(shows);
};

export const STATES = [
  ['startup-booting', 'home', 0, startup({ bootProgress: 0.45 })],
  ['startup-still', 'home', 0, startup({ bootProgress: 0.99, bootLong: true })],
  ['startup-failed', 'home', 0, startup({ bootProgress: 0.6, bootError: 'E-900 Firmware image signature invalid' })],
  ['standby', 'home', 1, async (p) => { await p.evaluate(() => window.__hmi.set('state', 'standby')); await p.waitForSelector('[data-standby]'); }],
  ['home-ready', 'home', 0],
  ['home-run', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'run'))],
  ['home-alarm', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'alarm'))],
  ['home-warning', 'home', 2, async (p) => { await p.evaluate(() => window.__hmi.set('state', 'warning')); await p.waitForSelector('[data-home][data-state="warning"] [data-action="errors"]'); }],
  // an error and a warning: both kinds of row and both buttons
  ['home-errors', 'home', 2, async (p) => { await p.evaluate(() => { window.__hmi.set('state', 'warning'); window.__hmi.set('state', 'alarm'); }); await p.locator('[data-action="errors"]').click(); await p.waitForSelector('[data-error-overlay] [data-action="ackWarnings"]'); }],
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
  ['favourites-empty', 'screen/favourites', 3, async (p) => { await p.evaluate(() => window.__hmi.store.replace('favourites', [])); await p.waitForSelector('[data-list-empty]'); }],
  ['edit-numeric', 'screen/label', 3, async (p) => p.locator('[data-row="117"]').click()],
  ['edit-select', 'screen/speed', 3, async (p) => p.locator('[data-row="118"]').click()],
  ['edit-text', 'screen/hmi', 3, async (p) => p.locator('[data-row="600"]').click()],
  ['edit-ip', 'screen/network', 3, async (p) => p.locator('[data-row="108"]').click()],
  ['edit-slider', 'screen/speed', 3, async (p) => p.locator('[data-row="122"]').click()],
  ['edit-date', 'screen/hmi', 3, async (p) => p.locator('[data-row="701"]').click()],
  ['edit-time', 'screen/hmi', 3, openRow(700, '[data-sheet]')],
  ['edit-language', 'screen/hmi', 3, openRow(500, '[data-sheet] .option-row')],
  ['edit-quicklink', 'screen/hmi', 3, async (p) => { await p.evaluate(() => window.__hmi.store.replace('favourites', [117, 613])); await openRow(614, '[data-quicklink-picker]')(p); }],
  ['help', 'screen/label', 3, async (p) => p.locator('[data-help-for="117"]').click()],
  ['confirm', 'screen/label', 3, async (p) => p.locator('[data-row="802"]').click()],
];

