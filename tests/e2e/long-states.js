import { STATES as PHASE12 } from './phase12-states.js';
import { STATES as PHASE3 } from './phase3-states.js';

/**
 * The longest content a user or the machine can produce (P4-13), put on top of the normal dummy
 * data, so the states of the other walks run unchanged with it.
 *
 * Lengths are the limits of the entry fields; WIDE is the same length in the widest letters.
 * The error texts come from the firmware and have no agreed limit: 120 characters are assumed.
 */
export const LONG = {
  user: 'maximilian.wassermannweg', // 24, core/validate.js USERNAME_MAX
  userWide: 'WWWWWWWWWWWWWWWWWWWWWWWW',
  device: 'Verpackungslinie-07-Etikettierer', // 32, AlphaKeyboard.js
  format: 'Mineralwasserflasche 1500 ml PET', // 32, CreateFormat.js
  formatWord: 'Mineralwasserflaschenetikett1500', // 32 without a space
  formatWide: 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW',
  file: 'Verpackungslinie-07-Etikettier_SN1043_2026-12-23', // 48, core/backup.js NAME_MAX
  fileWide: 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW',
  folder: 'Sicherungskopien-Verpackungslinie-07-Halle-Nord-',
  password: 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW1', // 32, core/validate.js PASSWORD_MAX
  // 240, Reporting.js COMMENT_MAX; the last word shows whether the end can be read
  comment: `${'Dispensing edge replaced, label sensor cleaned and taught again, web tension checked. '.repeat(3).slice(0, 233)} ENDE.`.padEnd(240, '!'),
  error: 'Label sensor signal outside the permitted range while the dispensing edge was moving to its end position, station 2 left',
  errorDe: 'Etikettensensorsignal außerhalb des zulässigen Bereichs während der Spendekantenpositionierung, Station 2 links, Endlage',
};
export const MANY = { users: 40, formats: 60, files: 60, errors: 200, diag: 300, favourites: 40, ids: 30 };

/** Runs in the page: fills the store. `L` = LONG, `M` = MANY. */
async function fill({ L, M }) {
  const { store, ctx } = window.__hmi;
  const { ERROR_CATALOGUE } = await import('/src/core/simulator.js');
  const now = Date.now();
  const DAY = 86_400_000;
  const no = (n) => String(n).padStart(2, '0');

  // users: the long names first, so logging in at a level takes one of them
  const user = (id, name, level, extra = {}) => ({ id, name, level, password: '1234', autoLogoffMin: 60, language: 502, lastPasswordChange: '2026-12-22', enabled: true, blacklist: [], whitelist: [], ...extra });
  const long = [1, 2, 3].map((l) => user(`x${l}`, l === 3 ? L.user : `${L.user.slice(0, 23)}${l}`, l));
  const wide = [1, 2, 3].map((l) => user(`y${l}`, `${L.userWide.slice(0, 23)}${l}`, l));
  const more = Array.from({ length: M.users }, (_, i) => user(`z${i}`, `operator.packaging.${no(i)}`, 1 + (i % 3)));
  const off = [user('d1', `${L.user.slice(0, 23)}9`, 3, { enabled: false, disabledAt: '2026-12-22' }), user('d2', `${L.userWide.slice(0, 23)}9`, 1, { enabled: false, disabledAt: '2026-12-22' })];
  // every administrator list below is as long as it gets: the parameters with the longest names
  const byName = [...ctx.data.params].filter((p) => p.editable).sort((a, b) => ctx.t(b.labelKey).length - ctx.t(a.labelKey).length);
  long[0].blacklist = byName.slice(0, M.ids).map((p) => p.id);
  long[0].whitelist = byName.slice(M.ids, 2 * M.ids).map((p) => p.id);
  store.replace('users', [...long, ...store.get('users'), ...wide, ...more, ...off]);

  // parameters: the highest value (with a decimal where one is allowed), the longest option, all on.
  // Left alone: speed by input or fixed (118, the slider needs fixed), language, layout, theme, stand-by, quicklinks, the password rules, recording
  const keep = new Set([118, 500, 601, 608, 612, 613, 614, 615, 616, 617, 618, 619, 620, 621, 622, 623, 624, 625, 700, 701, 900, 906]);
  const values = {};
  for (const p of ctx.data.params) {
    if (keep.has(p.id)) continue;
    if (p.control === 'toggle') values[p.id] = true;
    else if (p.control === 'select') {
      const ids = p.options.map((o) => Number(o?.id ?? o)).filter((o) => ctx.option(o));
      if (ids.length) values[p.id] = ids.sort((a, b) => ctx.t(ctx.option(b).labelKey).length - ctx.t(ctx.option(a).labelKey).length)[0];
    } else if (p.control === 'ip') values[p.id] = '255.255.255.255';
    else if (p.control === 'text') values[p.id] = L.device;
    else if (typeof p.max === 'number') values[p.id] = p.type === 'Float' ? p.max - 0.1 : p.max;
    else if (p.type === 'Integer') values[p.id] = 4294967295;
    else if (p.type === 'Float') values[p.id] = 99999.9;
  }
  store.setParams(values);
  store.setParams({ 600: L.device, 614: 709, 615: byName[0].id, 616: byName[1].id, 617: 718 });
  store.replace('favourites', byName.slice(0, M.favourites).map((p) => p.id));

  // formats
  const base = store.get('formats');
  const format = (id, name, n, by) => ({ ...base[0], id, name, by, level: 3, savedAt: new Date(now - n * DAY).toISOString().slice(0, 19) });
  store.replace('formats', [
    format('g1', L.format, -3, L.user),
    format('g2', L.formatWord, -2, L.userWide),
    format('g3', L.formatWide, -1, L.userWide),
    ...base,
    ...Array.from({ length: M.formats }, (_, i) => format(`h${i}`, `Bottle ${no(i)} · 1500 ml`, 200 + i, L.user)),
  ]);
  store.set('settings', { loadedFormat: 'g1' });

  // USB drive: long files and folders, a long list, a deep path
  const usb = structuredClone(store.get('usb'));
  const bak = usb.folders['USB/backups'].find((e) => e.name.endsWith('.bak'));
  const files = [L.file, L.fileWide].flatMap((n) => ['.bak', '.fmt'].map((x) => ({ ...bak, name: n + x, size: '1023.9 MB' })));
  files.push({ type: 'file', name: `${L.file}.pdf`, size: '1023.9 MB', date: '22.12.26' });
  usb.folders.USB.push({ type: 'folder', name: L.folder });
  usb.folders[`USB/${L.folder}`] = [{ type: 'folder', name: L.folder }, { type: 'folder', name: L.fileWide }, ...files];
  usb.folders[`USB/${L.folder}/${L.fileWide}`] = [];
  usb.folders[`USB/${L.folder}/${L.folder}`] = [...files, ...Array.from({ length: M.files }, (_, i) => ({ ...bak, name: `XLS22X_SN1043_2026-11-${no(i)}.bak` }))];
  const fw = { type: 'file', version: '12.34.567', size: '1023.9 MB', date: '22.12.26' };
  usb.folders['USB/firmware'].push({ ...fw, name: `${L.file}.fw` }, { ...fw, name: `${L.fileWide}.fw`, signed: false });
  store.replace('usb', usb);

  // errors: long texts, a full history and several at once
  for (const [code, sev] of [['E-901', 'high'], ['E-902', 'mid'], ['W-903', 'low']])
    ERROR_CATALOGUE[code] = { severity: sev, text: L.error, textDe: L.errorDe, help: `${L.error}. `.repeat(5).slice(0, 600), helpDe: `${L.errorDe}. `.repeat(5).slice(0, 600) };
  const codes = ['E-901', 'E-902', 'W-903', 'E-207'];
  store.replace('errorlog', Array.from({ length: M.errors }, (_, i) => {
    const code = codes[(M.errors - 1 - i) % 4];
    return { code, severity: ERROR_CATALOGUE[code].severity, at: now - (M.errors - i) * 3_600_000, level: 1 + (i % 3), user: i % 2 ? L.user : L.userWide };
  }));

  // diagnosis recording: full
  store.replace('diag', {
    since: now - 400 * DAY,
    stoppedAt: null,
    entries: Array.from({ length: M.diag }, (_, i) => ({
      at: now - (M.diag - i) * 60_000,
      type: ['param', 'format', 'error', 'login'][i % 4],
      detail: [`${byName[0].name}: 4294967295 → 4294967295`, `overwrote ${L.formatWide} (128 parameters)`, `E-901 ${L.error}`, L.userWide][i % 4],
      level: 3,
      user: i % 2 ? L.user : L.userWide,
    })),
  });
  // a commit under the long name, for the "last report" line
  store.set('logs', (l) => [...l, { at: now, type: 'service', detail: L.comment, level: 3, user: L.userWide }]);
}

/** A state with the long content: fill, log in again (now a long name), draw the screen, then the step. */
const long = ([name, route, level, step]) => [
  name,
  route,
  level,
  async (page) => {
    await page.evaluate(fill, { L: LONG, M: MANY });
    await page.evaluate(
      ({ route, level }) => {
        const api = window.__hmi;
        api.set('level', '0');
        if (level) api.set('level', String(level));
        api.go(route === 'home' ? 'login' : 'home');
        api.go(route);
        api.ctx.toast.hide();
      },
      { route, level },
    );
    if (step) await step(page);
  },
];

const click = (p, sel) => p.locator(sel).first().click();
const type = async (p, text) => {
  // through the keyboard's own handlers, without looking for each key's layout
  for (const ch of text) {
    const key = p.locator(`[data-keys] [data-key="${ch === ' ' ? '␣' : ch}"]`);
    await key.click();
  }
};
const enter = (p) => click(p, '[data-keys] [data-key="↵"]');
const ok = (p) => p.locator('.modal').last().locator('[data-action="ok"]').click();
const wideDevice = (p) => p.evaluate(() => window.__hmi.store.setParam(600, 'W'.repeat(32)));
const toast = (p) => p.waitForSelector('.toast');
const openFolder = async (p, ...names) => {
  for (const n of names) await p.locator(`[data-action="open"][data-id="${n}"]`).click();
};

/** States that only long content brings up. */
const OWN = [
  // log-in and the user's own pages
  ['login-long', 'login', 0, async (p) => click(p, '[data-id="x3"]')],
  ['login-wide', 'login', 0, async (p) => { await click(p, '[data-id="y3"]'); await click(p, '[data-show], [data-action="toggleShow"]'); await click(p, '[data-action="mode"]'); await type(p, 'w'.repeat(32)); }],
  ['login-toast', 'home', 0, async (p) => { await p.evaluate((n) => window.__hmi.ctx.toast.ok(window.__hmi.ctx.t('toast.loggedIn', { name: n })), LONG.userWide); await toast(p); }],
  ['user-wide', 'user', 3, async (p) => p.evaluate(() => { const { ctx, store } = window.__hmi; ctx.login(store.get('users').find((u) => u.id === 'y3')); ctx.toast.hide(); window.__hmi.go('home'); window.__hmi.go('user'); })],
  ['user-logout', 'user', 3, async (p) => click(p, '[data-action="logout"]')],
  ['usermanage-own-wide', 'screen/usermanage', 1, async (p) => p.evaluate(() => { const { ctx, store } = window.__hmi; ctx.login(store.get('users').find((u) => u.id === 'y1')); ctx.toast.hide(); window.__hmi.go('home'); window.__hmi.go('screen/usermanage'); })],
  // user administration
  ['useradmin-long', 'screen/usermanage', 3, async (p) => click(p, '[data-uid="x1"]')],
  ['useradmin-long-ids', 'screen/usermanage', 3, async (p) => { await click(p, '[data-uid="x1"]'); await p.locator('[data-idlist="whitelist"]').scrollIntoViewIfNeeded(); }],
  ['useradmin-wide', 'screen/usermanage', 3, async (p) => click(p, '[data-uid="y1"]')],
  ['useradmin-self', 'screen/usermanage', 3, async (p) => click(p, '[data-uid="x3"]')],
  ['useradmin-reset', 'screen/usermanage', 3, async (p) => { await click(p, '[data-uid="y1"]'); await click(p, '[data-action="password"]'); }],
  ['useradmin-disabled', 'screen/usermanage', 3, async (p) => { await p.locator('[data-users-disabled]').scrollIntoViewIfNeeded(); }],
  ['useradmin-disable', 'screen/usermanage', 3, async (p) => { await click(p, '[data-uid="y1"]'); await click(p, '[data-action="disable"]'); await p.waitForSelector('.modal'); }],
  ['createuser-name', 'screen/createuser', 3, async (p) => { await click(p, '[data-edit="name"]'); await type(p, 'w'.repeat(24)); }],
  ['createuser-duplicate', 'screen/createuser', 3, async (p) => { await click(p, '[data-edit="name"]'); await type(p, 'w'.repeat(23)); await click(p, '[data-keys] [data-key="123"]'); await type(p, '1'); }],
  ['createuser-filled', 'screen/createuser', 3, async (p) => { await click(p, '[data-edit="name"]'); await type(p, 'w'.repeat(24)); await enter(p); await click(p, '[data-edit="password"]'); await click(p, '[data-action="toggleShow"]'); await type(p, 'w'.repeat(32)); await enter(p); }],
  // formats
  ['formats-long', 'screen/selectformat', 1, async (p) => click(p, '[data-id="g1"]')],
  ['formats-load-long', 'screen/selectformat', 1, async (p) => { await click(p, '[data-id="g3"]'); await click(p, '[data-action="load"]'); await p.waitForSelector('.modal'); }],
  ['formats-loaded-toast', 'screen/selectformat', 1, async (p) => { await click(p, '[data-id="g3"]'); await click(p, '[data-action="load"]'); await ok(p); await toast(p); }],
  ['formats-create-long', 'screen/createformat', 2, async (p) => { await type(p, 'w'.repeat(31)); await type(p, 'm'); }],
  ['formats-create-toolong', 'screen/createformat', 2, async (p) => type(p, 'w'.repeat(33))],
  ['formats-create-longdup', 'screen/createformat', 2, async (p) => type(p, 'w'.repeat(32))],
  // home and errors
  ['home-wide', 'home', 0, wideDevice],
  ['home-wide-alarm', 'home', 4, async (p) => { await wideDevice(p); await p.evaluate(() => window.__hmi.set('state', 'alarm')); }],
  ['home-secure-recording', 'home', 4, async (p) => p.evaluate(() => { window.__hmi.store.setParam(900, true); window.__hmi.set('state', 'warning'); })],
  ['standby-wide', 'home', 1, async (p) => { await wideDevice(p); await p.evaluate(() => window.__hmi.set('state', 'standby')); await p.waitForSelector('[data-standby]'); }],
  ['home-long-run', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'run'))],
  ['home-long-errors', 'home', 2, async (p) => { await p.evaluate(() => { const { sim } = window.__hmi; sim.injectError('W-903'); for (const c of ['E-901', 'E-902', 'E-207', 'E-031', 'E-402']) sim.injectError(c); }); await click(p, '[data-action="errors"]'); await p.waitForSelector('[data-error-overlay]'); }],
  ['home-long-banner', 'home', 2, async (p) => p.evaluate(() => { const { sim } = window.__hmi; sim.injectError('W-903'); for (const c of ['E-901', 'E-902', 'E-207', 'E-031', 'E-402']) sim.injectError(c); })],
  ['errorhistory-long', 'screen/errorhistory', 3, async (p) => { await click(p, '[data-err="E-901"]'); await p.waitForSelector('.modal'); }],
  ['errorhistory-longsearch', 'screen/errorhistory', 3, async (p) => { await click(p, '[data-err-search]'); await type(p, 'w'.repeat(40)); }],
  ['startup-long', 'home', 0, async (p) => { await p.evaluate((e) => { window.__hmi.store.set('machine', { booted: false, bootLong: false, bootProgress: 0.6, bootError: `E-901 ${e}` }); window.__hmi.go('startup'); }, LONG.error); await p.waitForSelector('[data-startup]'); }],
  // files
  ['backup-long', 'screen/backup', 3, async (p) => { await openFolder(p, LONG.folder); await click(p, `[data-id="${LONG.file}.bak"]`); }],
  ['backup-deep', 'screen/backup', 3, async (p) => { await openFolder(p, LONG.folder, LONG.folder); await click(p, `[data-id="${LONG.fileWide}.fmt"]`); }],
  ['backup-long-load', 'screen/backup', 3, async (p) => { await openFolder(p, LONG.folder); await click(p, `[data-id="${LONG.fileWide}.bak"]`); await click(p, '[data-action="load"]'); await p.waitForSelector('.modal'); }],
  ['backup-long-name', 'screen/backup', 3, async (p) => { await openFolder(p, LONG.folder, LONG.folder); await click(p, '[data-action="create"]'); }],
  ['backup-long-keys', 'screen/backup', 3, async (p) => { await openFolder(p, LONG.folder); await click(p, '[data-action="create"]'); await click(p, '[data-action="editName"]'); for (let i = 0; i < 48; i++) await click(p, '[data-keys] [data-key="⌫"]'); await type(p, 'w'.repeat(48)); }],
  ['backup-long-overwrite', 'screen/backup', 3, async (p) => {
    await openFolder(p, LONG.folder);
    await click(p, '[data-action="create"]');
    // the suggested name is free (it carries today's date): make it one that exists
    await p.evaluate(() => { const { store } = window.__hmi; const usb = structuredClone(store.get('usb')); for (const f of Object.values(usb.folders)) for (const e of f) if (e.name.endsWith('.bak')) e.name = `${document.querySelector('[data-entry]').textContent}.bak`; store.replace('usb', usb); });
    await click(p, '[data-action="save"]');
    await p.waitForSelector('.modal');
  }],
  ['backup-long-done', 'screen/backup', 3, async (p) => { await openFolder(p, LONG.folder, LONG.fileWide); await click(p, '[data-action="create"]'); await click(p, '[data-action="save"]'); await p.waitForSelector('[data-backup-result]', { timeout: 8000 }); }],
  ['fw-long', 'screen/fwupdate', 3, async (p) => click(p, `[data-id="${LONG.file}.fw"]`)],
  ['fw-long-install', 'screen/fwupdate', 3, async (p) => { await click(p, `[data-id="${LONG.fileWide}.fw"]`); await click(p, '[data-action="install"]'); await p.waitForSelector('.modal'); }],
  ['fw-long-rejected', 'screen/fwupdate', 3, async (p) => { await click(p, `[data-id="${LONG.fileWide}.fw"]`); await click(p, '[data-action="install"]'); await ok(p); await p.waitForSelector('[data-fw-result]', { timeout: 8000 }); }],
  // reporting: the whole comment, while typing and after
  ['reporting-long-typing', 'screen/reporting', 3, async (p) => { await click(p, '[data-comment]'); await click(p, '[data-keys] [data-key="⇧"]'); await type(p, 'w'.repeat(236)); await type(p, 'ende'); }],
  ['reporting-long', 'screen/reporting', 3, async (p) => { await click(p, '[data-comment]'); await click(p, '[data-keys] [data-key="⇧"]'); for (let i = 0; i < 30; i++) await type(p, i % 3 ? 'sensor ' : 'edge ok'); await enter(p); }],
  ['reporting-long-commit', 'screen/reporting', 3, async (p) => { await click(p, '[data-action="commit"]'); await p.waitForTimeout(100); }],
  // editors
  ['edit-text-long', 'screen/hmi', 3, async (p) => click(p, '[data-row="600"]')],
  ['edit-numeric-max', 'screen/label', 3, async (p) => { await click(p, '[data-row="117"]'); for (const k of '999999999') await click(p, `[data-keys] [data-key="${k}"]`); await enter(p); }],
  ['help-long', 'screen/label', 3, async (p) => {
    // the longest help body of a row on this screen
    const id = await p.evaluate(() => [...document.querySelectorAll('[data-help-for]')].map((b) => Number(b.dataset.helpFor)).sort((a, b) => ((b * 37) % 601) - ((a * 37) % 601))[0]);
    await click(p, `[data-help-for="${id}"]`);
    await p.waitForSelector('[data-help]');
  }],
  ['search-long', 'screen/search', 3, async (p) => type(p, 'w'.repeat(40))],
  ['diaglogs-full', 'screen/diaglogs', 3],
];

export const LONG_STATES = [...PHASE12, ...PHASE3, ...OWN].map(long);
