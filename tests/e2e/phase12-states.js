import { readFileSync } from 'node:fs';

/**
 * The Phase 1-2 screens in their notable states: home, log-in, every menu and parameter list from
 * the menu tree, the editors, help and confirmation. Shared by the landscape walk (P4-02a) and the
 * German walk (P4-03). Each entry: [name, route, level, step?].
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

export const STATES = [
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

