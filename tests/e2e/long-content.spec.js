import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { landscapeWalk, chunk, auditLayout } from './layout.js';
import { auditControls } from './controls.js';
import { LONG_STATES } from './long-states.js';

// P4-13: every screen holds with the longest names, highest values and fullest lists: no text is
// lost, no control is moved, covered or pushed off the screen. RH and the 180° variants share these
// layouts (P4-02a/b), and the theme moves nothing.
const WALKS = [
  { project: 'portrait', orientation: 'portrait', lang: 'en' },
  { project: 'portrait', orientation: 'portrait', lang: 'de' },
  { project: 'landscape', orientation: 'landscape-lh', lang: 'en' },
  { project: 'landscape', orientation: 'landscape-lh', lang: 'de' },
];
const PARTS = 6;

/** Texts shortened on purpose, with the place where they can be read in full. */
const SHORTENED = [
  { path: /^div > button\[data-action=open\] > span > span$/, state: /^errorhistory/, full: 'error message, two lines in the list: in full in the dialog the row opens' },
  { path: /^button\[data-action=quick\] > div > span > span\[data-fit=1[57]\]$/, state: /^(home|login-toast|standby)/, full: 'parameter name on a quicklink card: in full on the row the card opens' },
  { path: /\[data-selection\]$/, state: /^backup/, full: 'selected file above the buttons: in full in the selected row' },
  { path: /\[data-backup-name\] > div$/, state: /^backup-long/, full: 'folder above the file name (landscape): in full in the path bar of the page before' },
  { path: /span\[data-path\] > span$/, state: /^backup/, full: 'folders above the open one in the path bar: in full one level up' },
  { path: /header\[data-branch=usermgmt\] > div > h1/, state: /^useradmin/, full: 'user name in the title, widest letters only: in full on the card below' },
  { path: /header\[data-branch\] > div > div\[data-fit=15\]$/, state: /^login-wide/, full: 'user name under "Log in", widest letters only: in full in the list before' },
];
const onPurpose = (state, i) => i.kind === 'truncated' && SHORTENED.some((s) => s.path.test(i.path) && s.state.test(state));

test.use({ trace: 'off' });

for (const { project, orientation, lang } of WALKS)
  for (let i = 0; i < PARTS; i++)
    test(`${lang} ${orientation}: every screen holds the longest content (${i + 1}/${PARTS})`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== project, `${orientation} needs the ${project} viewport`);
      test.setTimeout(300_000);
      const audit = async (p) => [...(await auditLayout(p)), ...(await auditControls(p))];
      const report = await landscapeWalk(page, testInfo, chunk(LONG_STATES, i, PARTS), { open, hideDev, orientations: [orientation], lang, audit });
      const failing = Object.fromEntries(
        Object.entries(report)
          .map(([k, v]) => [k, Array.isArray(v) ? v.filter((f) => !onPurpose(k, f)) : v])
          .filter(([, v]) => v.length),
      );
      expect(failing).toEqual({});
    });

// the end of what is typed stays in sight, also where the field scrolls
test('a full comment shows its end while typing', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, 'screen/reporting', { level: 3 });
  await hideDev(page);
  await page.locator('[data-comment]').click();
  const key = page.locator('[data-keys] [data-key="w" i]');
  for (let i = 0; i < 240; i++) await key.click();
  await expect(page.locator('[data-count]')).toHaveText('240/240');
  const left = await page.locator('[data-entry]').evaluate((n) => n.scrollHeight - n.clientHeight - n.scrollTop);
  expect(left).toBeLessThanOrEqual(1);
});

// the check itself: planted faults are found, the untouched screen is clean
test('the control check finds planted faults', async ({ page }) => {
  await open(page, 'screen/speed', { level: 3 });
  await hideDev(page);
  await page.waitForTimeout(300);
  expect(await auditControls(page)).toEqual([]);
  await page.evaluate(() => {
    const btn = (id, css) => `<button data-planted="${id}" style="position:absolute;width:60px;height:40px;${css}">x</button>`;
    document.querySelector('.hmi').insertAdjacentHTML(
      'beforeend',
      `<div data-sheet style="position:absolute;inset:0;z-index:60">${btn('below', 'left:10px;bottom:-20px')}${btn('one', 'left:100px;top:100px')}${btn('two', 'left:140px;top:120px')}${btn('beside', 'left:220px;top:100px')}
        <div data-planted="wide" style="position:absolute;left:10px;top:200px;width:100px;height:50px;overflow-y:auto"><i style="display:block;width:150px;height:20px"></i></div></div>`,
    );
    document.querySelector('.hmi__nav > button').style.flexGrow = '2';
  });
  const found = (await auditControls(page)).map((i) => `${i.kind}:${[...i.path.matchAll(/planted=(\w+)/g)].map((m) => m[1]).join('+') || i.path}`);
  expect(found.sort()).toEqual(['bars:nav', 'outside:below', 'overlaps:one+two', 'sideways:wide']);
});
