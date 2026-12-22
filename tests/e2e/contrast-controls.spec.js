import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { walk, audit, chunk, EXTRA_STATES } from './contrast.js';
import { STATES as PHASE12 } from './phase12-states.js';
import { STATES as PHASE3 } from './phase3-states.js';

// P4-10: icons, field borders, switches, sliders and status marks reach 3:1 in both themes on every
// screen state, scrolled to the end; disabled controls are exempt (WCAG 1.4.11).
const STATES = [...PHASE12, ...EXTRA_STATES, ...PHASE3];
const PARTS = 5;
test.use({ trace: 'off' }); // the findings and screenshots say it all; tracing doubles the run time

for (let i = 0; i < PARTS; i++) {
  test(`icons and controls pass contrast in both themes (${i + 1}/${PARTS})`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const { failing, counts } = await walk(page, testInfo, chunk(STATES, i, PARTS), { open, hideDev, themes: ['dark', 'light'], kinds: ['icon', 'control'], shots: false });
    expect(counts.icon).toBeGreaterThan(100);
    expect(counts.control).toBeGreaterThan(50);
    expect(failing).toEqual({});
  });
}

// the audit itself: planted low-contrast parts are found, below the fold too, and disabled ones are not
test('the audit finds planted low-contrast parts', async ({ page }) => {
  await open(page, 'screen/hmi', { level: 4 });
  await hideDev(page);
  const kinds = ['text', 'icon', 'control'];
  const before = (await audit(page, { kinds })).issues.length;
  await page.evaluate(() => {
    const low = 'color:#333849';
    const scroller = [...document.querySelectorAll('.hmi__main *')].find((n) => n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY));
    scroller.insertAdjacentHTML(
      'beforeend',
      `<div style="background:#313648;padding:8px" data-planted>
        <p style="${low}">planted text</p>
        <svg class="icon" data-icon="planted" style="${low};width:24px;height:24px"><use href="#icon-lock"></use></svg>
        <span style="display:block;width:12px;height:12px;background:#333849"></span>
        <div class="field-border" style="background:#333849">x</div>
        <p style="${low}" aria-disabled="true">planted disabled</p>
        <p style="background-image:linear-gradient(#313648,#eff6ff);color:#eff6ff">planted gradient</p>
      </div>`,
    );
  });
  const { issues, counts } = await audit(page, { kinds });
  expect(counts.steps).toBeGreaterThan(1);
  const planted = issues.filter((i) => i.path.includes('data-planted') || i.what.startsWith('planted'));
  expect(planted.map((i) => `${i.kind}:${i.what}`).sort()).toEqual(['control:entry field', 'control:mark', 'icon:planted', 'text:planted gradient', 'text:planted text']);
  expect(issues.length).toBe(before + 5);
});
