/**
 * The Phase 3 screens in their notable states, shared by the light-theme audit (P4-01b) and the
 * landscape walk (P4-02b). Each entry: [name, route, level, step?]; step(page) brings the screen
 * into the state after a fresh load.
 */
export const keys = async (p, list) => {
  for (const k of list) await p.locator(`[data-keys] [data-key="${k}"]`).click();
};
// the password step as far as the new password, then the repeat, then done (which opens "machine")
const wizardPassword = async (p, upTo = 'done') => {
  // earlier states saved a changed password in this browser: start from the delivery password
  await p.evaluate(() => { const { store } = window.__hmi; store.replace('users', store.get('users').map((u) => (u.name === 'm.mustermann' ? { ...u, password: '1234' } : u))); });
  await p.locator('[data-wizard="password"] [data-action="mode"]').click();
  await keys(p, ['1', '2', '3', '4']);
  await p.locator('[data-keys] [data-key="↵"]').click();
  await p.locator('[data-wizard="password"] [data-action="mode"]').click();
  const pw = ['a', 'b', '⇧', 'C', '123', '1', '!', '9'];
  if (upTo === 'new') {
    await keys(p, pw.slice(0, 2)); // some rules met, some not
    await p.waitForSelector('[data-wizard="password"][data-phase="new"] [data-pw-rules]');
    return;
  }
  await keys(p, pw);
  await p.locator('[data-keys] [data-key="↵"]').click();
  if (upTo === 'repeat') return void (await p.waitForSelector('[data-wizard="password"][data-phase="repeat"]'));
  await keys(p, pw);
  await p.locator('[data-keys] [data-key="↵"]').click();
};

const wizardStep = (key, nexts) => async (p) => {
  await wizardPassword(p);
  for (let i = 0; i < nexts; i++) await p.locator('[data-action="next"]').click();
  await p.waitForSelector(`[data-wizard="${key}"]`);
};
// the older backup (other label length and speed), but with this walk's language, layout and theme:
// the seeded one would switch the display back to English portrait
const loadBackup = async (p) => {
  const name = await p.evaluate(() => {
    const { store } = window.__hmi;
    const usb = structuredClone(store.get('usb'));
    const file = usb.folders['USB/backups'].filter((e) => e.name.endsWith('.bak')).sort((a, b) => a.at - b.at)[0];
    for (const id of [500, 601, 612]) file.data.params[id] = store.getParam(id);
    store.replace('usb', usb);
    return file.name;
  });
  await p.locator('[data-id="backups"]').click();
  await p.locator(`[data-id="${name}"]`).click();
  await p.locator('[data-action="load"]').click();
  await p.locator('.modal').last().locator('[data-action="ok"]').click();
  await p.waitForSelector('[data-backup-result="ok"]', { timeout: 8000 });
};

export const STATES = [
  // formats
  ['formats-select', 'screen/selectformat', 1, async (p) => p.locator('[data-id="f-bottle330"]').click()],
  ['formats-modify', 'screen/modifyformat', 2],
  ['formats-create-dup', 'screen/createformat', 2, async (p) => keys(p, [...'carton', '␣', ...'side'])],
  ['formats-empty', 'screen/selectformat', 1, async (p) => p.evaluate(() => window.__hmi.store.replace('formats', []))],
  // service tests
  ['speedtest-result', 'screen/speedtest', 2, async (p) => p.evaluate(() => { const { sim } = window.__hmi; sim.startSpeedTest(); sim.tick(); sim.stopSpeedTest(); })],
  ['speedtest-running', 'screen/speedtest', 2, async (p) => { await p.evaluate(() => window.__hmi.sim.startSpeedTest()); await p.waitForSelector('[data-measuring]'); }],
  ['speedtest-nosignal', 'screen/speedtest', 1, async (p) => p.evaluate(() => window.__hmi.set('state', 'nosignal'))],
  ['iotest-forced', 'screen/iotest', 3, async (p) => p.evaluate(() => window.__hmi.sim.forceOutput('X2.1', true))],
  ['iotest-readonly', 'screen/iotest', 1],
  ['applicatortest', 'screen/applicatortest', 3],
  ['testmode', 'screen/testmode', 3],
  // diagnostics and files
  ['diaglogs', 'screen/diaglogs', 3, async (p) => p.locator('[data-diag-toggle] [role="switch"]').click()],
  ['diaglogs-empty', 'screen/diaglogs', 3, async (p) => { await p.evaluate(() => { const { store } = window.__hmi; store.setParam(900, false); store.replace('diag', { since: null, stoppedAt: null, entries: [] }); }); await p.waitForSelector('[data-diag-state="off"]'); }],
  ['diaglogs-empty-readonly', 'screen/diaglogs', 1, async (p) => { await p.evaluate(() => { const { store } = window.__hmi; store.setParam(900, false); store.replace('diag', { since: null, stoppedAt: null, entries: [] }); }); await p.waitForSelector('[data-diag-state="off"]'); }],
  ['diaglogs-on-empty', 'screen/diaglogs', 3, async (p) => { await p.evaluate(() => { const { store } = window.__hmi; store.setParam(900, true); store.replace('diag', { since: Date.now(), stoppedAt: null, entries: [] }); }); await p.waitForSelector('[data-diag-state="on"]'); }],
  ['errorhistory', 'screen/errorhistory', 1],
  ['errorhistory-empty', 'screen/errorhistory', 3, async (p) => p.evaluate(() => window.__hmi.store.replace('errorlog', []))],
  ['errorhistory-detail', 'screen/errorhistory', 1, async (p) => p.locator('[data-err="E-207"]').first().click()],
  ['errorhistory-search', 'screen/errorhistory', 1, async (p) => { await p.locator('[data-err-search]').click(); await keys(p, ['e', '123', '2']); }],
  ['reporting', 'screen/reporting', 3],
  ['usermodified', 'screen/usermodified', 3],
  ['backup-browse', 'screen/backup', 3, async (p) => { await p.locator('[data-id="backups"]').click(); await p.locator('[data-id="bottle-330ml_template.fmt"]').click(); }],
  ['backup-name', 'screen/backup', 2, async (p) => p.locator('[data-action="create"]').click()],
  ['backup-running', 'screen/backup', 2, async (p) => { await p.locator('[data-action="create"]').click(); await p.locator('[data-action="save"]').click(); await p.waitForTimeout(900); }],
  ['backup-done', 'screen/backup', 2, async (p) => { await p.locator('[data-action="create"]').click(); await p.locator('[data-action="save"]').click(); await p.waitForSelector('[data-backup-result]', { timeout: 8000 }); }],
  ['backup-loaded', 'screen/backup', 3, loadBackup],
  ['backup-nousb', 'screen/backup', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'nousb'))],
  ['fw-select', 'screen/fwupdate', 3, async (p) => p.locator('[data-id="XLS22x_v0.02.fw"]').click()],
  ['fw-running', 'screen/fwupdate', 3, async (p) => { await p.locator('[data-id="XLS22x_v0.02.fw"]').click(); await p.locator('[data-action="install"]').click(); await p.locator('.modal').last().locator('[data-action="ok"]').click(); await p.waitForTimeout(1500); }],
  ['fw-success', 'screen/fwupdate', 3, async (p) => { await p.locator('[data-id="XLS22x_v0.02.fw"]').click(); await p.locator('[data-action="install"]').click(); await p.locator('.modal').last().locator('[data-action="ok"]').click(); await p.waitForSelector('[data-fw-result="success"]', { timeout: 12_000 }); }],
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
  ['wizard-pw-new', 'screen/wizard', 0, async (p) => wizardPassword(p, 'new')],
  ['wizard-pw-repeat', 'screen/wizard', 0, async (p) => wizardPassword(p, 'repeat')],
  ['wizard-pw-done', 'screen/wizard', 0, async (p) => { await wizardPassword(p); await p.locator('[data-action="prev"]').click(); await p.waitForSelector('[data-pw-done]'); }],
  ['wizard-machine', 'screen/wizard', 0, wizardStep('machine', 0)],
  ['wizard-display', 'screen/wizard', 0, wizardStep('display', 1)],
  ['wizard-network', 'screen/wizard', 0, wizardStep('network', 2)],
  ['wizard-labelling', 'screen/wizard', 0, wizardStep('labelling', 3)],
  ['wizard-summary', 'screen/wizard', 0, wizardStep('summary', 4)],
];

