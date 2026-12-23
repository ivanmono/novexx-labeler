import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { landscapeWalk, chunk } from './layout.js';
import { auditAlignment } from './alignment.js';
import { STATES as PHASE12 } from './phase12-states.js';
import { STATES as PHASE3 } from './phase3-states.js';

// P4-12: every screen keeps its margins, edges, gaps and centring within 1 px. The 180° variants are
// the same layout turned, and colours do not move anything, so the dark theme stands for both.
// What stays off is listed with its reason in EXCEPTIONS (alignment.js).
const STATES = [...PHASE12, ...PHASE3];
const WALKS = [
  { project: 'portrait', orientation: 'portrait', lang: 'en' },
  { project: 'portrait', orientation: 'portrait', lang: 'de' },
  { project: 'landscape', orientation: 'landscape-lh', lang: 'en' },
  { project: 'landscape', orientation: 'landscape-rh', lang: 'en' },
  { project: 'landscape', orientation: 'landscape-lh', lang: 'de' },
];
const PARTS = 5;
test.use({ trace: 'off' });

for (const { project, orientation, lang } of WALKS)
  for (let i = 0; i < PARTS; i++)
    test(`${lang} ${orientation}: every screen is aligned (${i + 1}/${PARTS})`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== project, `${orientation} needs the ${project} viewport`);
      test.setTimeout(240_000);
      const report = await landscapeWalk(page, testInfo, chunk(STATES, i, PARTS), { open, hideDev, orientations: [orientation], lang, audit: auditAlignment });
      const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
      expect(failing).toEqual({});
    });

// the check itself: planted faults are found, the same things done right are not
test('the alignment check finds planted faults', async ({ page }) => {
  await open(page, 'screen/speed', { level: 3 });
  await hideDev(page);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(300);
  expect(await auditAlignment(page)).toEqual([]);
  await page.evaluate(() => {
    const btn = (id, style, body) => `<button data-planted="${id}" style="display:flex;align-items:center;justify-content:center;width:200px;height:60px;background:#456;${style}">${body}</button>`;
    document.querySelector('.param-list').insertAdjacentHTML('beforeend', `
      <div data-planted="ok">${btn('good', '', 'planted')}</div>
      <div data-planted="wrong">${btn('low', 'padding-top:8px', 'planted')}${btn('aside', 'padding-left:12px', 'planted')}</div>
      <div data-planted="tight">${btn('full', '', '<span style="display:block;width:196px;text-align:justify;text-align-last:justify">p l a n t e d</span>')}</div>
      <div data-planted="steps">${[0, 0, 9].map((m) => `<i style="display:block;height:20px;background:#456;margin-top:${m}px"></i>`).join('')}</div>
      <div data-planted="edges"><i style="display:block;height:20px;background:#456"></i><b style="display:block;height:20px;background:#456;margin-left:5px"></b></div>
      <div data-planted="wide" style="flex:none;height:20px;background:#456;margin:0 -6px"></div>`);
    document.querySelector('[data-row] svg').style.marginRight = '5px';
  });
  const found = (await auditAlignment(page)).map((i) => `${i.kind}${i.side ? `-${i.side}` : ''}:${/planted=(\w+)\](?!.*planted=)/.exec(i.path)?.[1] ?? 'row'}`);
  expect([...new Set(found)].sort()).toEqual(['centre-x:aside', 'centre-y:low', 'edge-left:edges', 'edge-left:wide', 'edge-value:row', 'gap-y:steps', 'inset:full', 'margin-left:wide', 'margin-right:wide']);
});
