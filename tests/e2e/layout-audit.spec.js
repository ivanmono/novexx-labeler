import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { auditLayout } from './layout.js';

// P4-11: the layout check itself: planted faults are found, and the untouched screen is clean
test('the layout check finds planted faults', async ({ page }) => {
  await open(page, 'home', { level: 2 });
  await hideDev(page);
  await page.waitForTimeout(300);
  expect(await auditLayout(page)).toEqual([]);
  await page.evaluate(() => {
    const box = (id, css, inner) => `<div data-planted="${id}" style="position:absolute;z-index:60;left:20px;width:120px;background:#313648;${css}">${inner}</div>`;
    document.querySelector('.hmi').insertAdjacentHTML(
      'beforeend',
      box('sideways', 'top:60px;height:30px', '<span style="white-space:nowrap">planted much too long for its box</span>') +
        box('down', 'top:110px;height:20px', '<p style="line-height:24px">planted text on several lines in a low box</p>') +
        box('scrolls', 'top:180px;height:40px;overflow-y:auto', '<p>planted text on several lines in a scroll area is fine</p>') +
        box('cut', 'top:240px;height:24px;overflow:hidden', '<p style="line-height:24px">planted text on several lines, cut off</p>') +
        box('dots', 'top:330px;width:auto', '<p style="width:max-content;padding-right:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" data-tight>planted half a pixel</p>') +
        box('upright', 'top:360px;width:40px', '<p style="writing-mode:vertical-rl;max-height:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">planted</p>') +
        box('askew', 'top:290px;height:20px;overflow:hidden', '<div style="height:60px"></div>'),
    );
    const tight = document.querySelector('[data-tight]');
    tight.style.width = `${tight.getBoundingClientRect().width - 0.5}px`;
    document.querySelector('[data-planted="askew"]').scrollTop = 10;
  });
  const found = (await auditLayout(page)).filter((i) => i.path.includes('data-planted'));
  expect(found.map((i) => `${/data-planted=(\w+)/.exec(i.path)[1]}:${i.kind}`).sort()).toEqual(['askew:shifted', 'cut:clipped', 'dots:truncated', 'down:spills', 'sideways:spills']);
});
