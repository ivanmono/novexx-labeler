/**
 * The Phase 3 screens in their notable states, shared by the light-theme audit (P4-01b) and the
 * landscape walk (P4-02b). Each entry: [name, route, level, step?]; step(page) brings the screen
 * into the state after a fresh load.
 */
export const keys = async (p, list) => {
  for (const k of list) await p.locator(`[data-keys] [data-key="${k}"]`).click();
};
const wizardPassword = async (p) => {
  // earlier states saved a changed password in this browser: start from the delivery password
  await p.evaluate(() => { const { store } = window.__hmi; store.replace('users', store.get('users').map((u) => (u.name === 'm.mustermann' ? { ...u, password: '1234' } : u))); });
  await p.locator('[data-wizard="password"] [data-action="mode"]').click();
  await keys(p, ['1', '2', '3', '4']);
  await p.locator('[data-keys] [data-key="↵"]').click();
  await p.locator('[data-wizard="password"] [data-action="mode"]').click();
  const pw = ['a', 'b', '⇧', 'C', '123', '1', '!', '9'];
  await keys(p, pw);
  await p.locator('[data-keys] [data-key="↵"]').click();
  await keys(p, pw);
  await p.locator('[data-keys] [data-key="↵"]').click();
};

export const STATES = [
  // formats
  ['formats-select', 'screen/selectformat', 1, async (p) => p.locator('[data-id="f-bottle330"]').click()],
  ['formats-modify', 'screen/modifyformat', 2],
  ['formats-create-dup', 'screen/createformat', 2, async (p) => keys(p, [...'carton', '␣', ...'side'])],
  ['formats-empty', 'screen/selectformat', 1, async (p) => p.evaluate(() => window.__hmi.store.replace('formats', []))],
  // service tests
  ['speedtest-result', 'screen/speedtest', 2, async (p) => p.evaluate(() => { const { sim } = window.__hmi; sim.startSpeedTest(); sim.tick(); sim.stopSpeedTest(); })],
  ['speedtest-nosignal', 'screen/speedtest', 1, async (p) => p.evaluate(() => window.__hmi.set('state', 'nosignal'))],
  ['iotest-forced', 'screen/iotest', 3, async (p) => p.evaluate(() => window.__hmi.sim.forceOutput('X2.1', true))],
  ['applicatortest', 'screen/applicatortest', 3],
  ['testmode', 'screen/testmode', 3],
  // diagnostics and files
  ['diaglogs', 'screen/diaglogs', 3, async (p) => p.locator('[data-diag-toggle] [role="switch"]').click()],
  ['errorhistory', 'screen/errorhistory', 1],
  ['errorhistory-detail', 'screen/errorhistory', 1, async (p) => p.locator('[data-err="E-207"]').first().click()],
  ['errorhistory-search', 'screen/errorhistory', 1, async (p) => { await p.locator('[data-err-search]').click(); await keys(p, ['e', '123', '2']); }],
  ['reporting', 'screen/reporting', 3],
  ['usermodified', 'screen/usermodified', 3],
  ['backup-browse', 'screen/backup', 3, async (p) => { await p.locator('[data-id="backups"]').click(); await p.locator('[data-id="bottle-330ml_template.fmt"]').click(); }],
  ['backup-name', 'screen/backup', 2, async (p) => p.locator('[data-action="create"]').click()],
  ['backup-running', 'screen/backup', 2, async (p) => { await p.locator('[data-action="create"]').click(); await p.locator('[data-action="save"]').click(); await p.waitForTimeout(900); }],
  ['backup-done', 'screen/backup', 2, async (p) => { await p.locator('[data-action="create"]').click(); await p.locator('[data-action="save"]').click(); await p.waitForSelector('[data-backup-result]', { timeout: 8000 }); }],
  ['backup-nousb', 'screen/backup', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'nousb'))],
  ['fw-select', 'screen/fwupdate', 3, async (p) => p.locator('[data-id="XLS22x_v0.02.fw"]').click()],
  ['fw-running', 'screen/fwupdate', 3, async (p) => { await p.locator('[data-id="XLS22x_v0.02.fw"]').click(); await p.locator('[data-action="install"]').click(); await p.locator('.modal').last().locator('[data-action="ok"]').click(); await p.waitForTimeout(1500); }],
  ['fw-rejected', 'screen/fwupdate', 3, async (p) => { await p.locator('[data-id="XLS22x_v0.03-rc.fw"]').click(); await p.locator('[data-action="install"]').click(); await p.locator('.modal').last().locator('[data-action="ok"]').click(); await p.waitForSelector('[data-fw-result]', { timeout: 8000 }); }],
  // users
  ['createuser-blocked', 'screen/createuser', 3, async (p) => p.locator('[data-action="saveBlocked"]').click()],
  ['createuser-password', 'screen/createuser', 3, async (p) => { await p.locator('[data-edit="password"]').click(); await keys(p, ['a', 'b']); }],
  ['usersettings', 'screen/usersettings', 3],
  ['usermanage-own', 'screen/usermanage', 1],
  ['usermanage-password', 'screen/usermanage', 1, async (p) => p.locator('[data-action="changePassword"]').click()],
  ['useradmin-list', 'screen/usermanage', 3],
  ['useradmin-user', 'screen/usermanage', 3, async (p) => p.locator('[data-user-row="s.operator"]').click()],
  ['useradmin-readonly', 'screen/usermanage', 3, async (p) => p.locator('[data-user-row="service.pid"]').click()],
  ['useradmin-ids', 'screen/usermanage', 3, async (p) => { await p.locator('[data-user-row="s.operator"]').click(); await p.locator('[data-action="addId"][data-which="blacklist"]').click(); await keys(p, ['1', '1', '7']); }],
  ['securecode', 'screen/securecode', 0],
  ['securecode-request', 'screen/securecode', 3, async (p) => { await p.locator('[data-action="request"]').click(); await p.locator('.modal').last().locator('[data-action="ok"]').click(); }],
  ['securecode-open', 'screen/securecode', 4],
  ['securecode-erase', 'screen/securecode', 4, async (p) => p.locator('[data-action="erase"]').click()],
  ['country', 'screen/cracountry', 4],
  // help and wizard
  ['reportingqr', 'screen/reportingqr', 1],
  ['search-results', 'screen/search', 3, async (p) => { await keys(p, [...'label']); await p.locator('[data-keys] [data-key="↵"]').click(); }],
  ['search-toomany', 'screen/search', 3, async (p) => { await keys(p, ['e', 'r']); await p.locator('[data-keys] [data-key="↵"]').click(); }],
  ['search-nomatch', 'screen/search', 3, async (p) => keys(p, ['q', 'q', 'q'])],
  ['wizard-password', 'screen/wizard', 0],
  ['wizard-machine', 'screen/wizard', 0, wizardPassword],
  ['wizard-network', 'screen/wizard', 0, async (p) => { await wizardPassword(p); for (let i = 0; i < 2; i++) await p.locator('[data-action="next"]').click(); }],
  ['wizard-summary', 'screen/wizard', 0, async (p) => { await wizardPassword(p); for (let i = 0; i < 4; i++) await p.locator('[data-action="next"]').click(); }],
];

