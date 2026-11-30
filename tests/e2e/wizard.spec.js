import { test, expect } from '@playwright/test';
import { open, shot, hideDev } from './helpers.js';

// P3-21 Setup wizard (docx §8.16): first start + from Service; forced L3 password step; progress on
// every step; forward / back keep entries; skips in the summary; L3.
const keys = async (page, list) => {
  for (const k of list) await page.locator(`[data-keys] [data-key="${k}"]`).click();
};
const enter = (page) => page.locator('[data-keys] [data-key="↵"]').click();
const NEW = ['a', 'b', '⇧', 'C', '123', '1', '!', '9'];
const passwordStep = async (page) => {
  await page.locator('[data-wizard="password"] [data-action="mode"]').click(); // number keys
  await keys(page, ['1', '2', '3', '4']); // delivery password of m.mustermann
  await enter(page);
  await page.locator('[data-wizard="password"] [data-action="mode"]').click(); // letters
  await keys(page, NEW);
  await enter(page);
  await keys(page, NEW);
  await enter(page);
};

test.describe('setup wizard (P3-21)', () => {
  test('opens by itself after the very first boot', async ({ page }) => {
    await open(page, '', { nosplash: false });
    await expect(page).toHaveURL(/#\/screen\/wizard/, { timeout: 20000 });
    await expect(page.locator('[data-wizard="password"]')).toBeVisible();
  });

  test('first start: the password step cannot be skipped or left; progress shown', async ({ page }, testInfo) => {
    await open(page, 'screen/wizard', { level: 0 });
    await hideDev(page);
    await expect(page.locator('[data-wizard-progress]')).toHaveAttribute('data-wizard-progress', '0');
    await expect(page.locator('[data-action="skip"]')).toHaveCount(0);
    await expect(page.locator('.title-bar [data-action="back"]')).toHaveCount(0);
    await page.evaluate(() => window.__hmi.ctx.back());
    await expect(page.locator('.toast').last()).toContainText('Finish the setup first');
    await page.evaluate(() => window.__hmi.ctx.openMenu());
    await expect(page).toHaveURL(/#\/screen\/wizard/);
    await shot(page, testInfo, 'wizard-password');
  });

  test('full run: password, required step, skip, edit, back keeps entries, summary, finish', async ({ page }, testInfo) => {
    await open(page, 'screen/wizard', { level: 0 });
    await hideDev(page);
    await passwordStep(page);
    // logged in as the level-3 account with the new password
    expect(await page.evaluate(() => window.__hmi.ctx.level)).toBe(3);
    expect((await page.evaluate(() => window.__hmi.store.get('users').find((u) => u.name === 'm.mustermann'))).password).toBe('abC1!9');

    // machine: required, no skip
    await expect(page.locator('[data-wizard="machine"]')).toBeVisible();
    await expect(page.locator('[data-required]')).toContainText('Device Name');
    await expect(page.locator('[data-action="skip"]')).toHaveCount(0);
    await expect(page.locator('[data-wizard-progress]')).toHaveAttribute('data-wizard-progress', '20');
    await shot(page, testInfo, 'wizard-machine');
    await page.locator('[data-action="next"]').click();

    // display: skip
    await expect(page.locator('[data-wizard="display"]')).toBeVisible();
    await page.locator('[data-action="skip"]').click();

    // network: confirm as it is
    await page.locator('[data-action="next"]').click();

    // labelling: change the label length with the normal keypad
    await page.locator('[data-wizard-rows] [data-row="117"]').click();
    const sheet = page.locator('[data-sheet]');
    for (const k of ['1', '2', '0']) await sheet.locator(`[data-key="${k}"]`).click();
    await sheet.locator('[data-key="↵"]').click();
    await expect(page.locator('[data-wizard-rows] [data-row="117"] [data-value]')).toHaveText('120 mm');

    // back and forward keep everything
    await page.locator('[data-action="prev"]').click();
    await expect(page.locator('[data-wizard="network"]')).toBeVisible();
    await page.locator('[data-action="next"]').click();
    await expect(page.locator('[data-wizard-rows] [data-row="117"] [data-value]')).toHaveText('120 mm');
    await page.locator('[data-action="next"]').click();

    // summary
    await expect(page.locator('[data-wizard="summary"]')).toBeVisible();
    await expect(page.locator('[data-wizard-progress]')).toHaveAttribute('data-wizard-progress', '100');
    await expect(page.locator('[data-sum="display"] [data-status]').first()).toHaveText('Skipped');
    await expect(page.locator('[data-sum-param="117"]')).toContainText('80 mm → 120 mm');
    await expect(page.locator('[data-sum-param="117"] [data-status]')).toHaveText('Changed');
    await expect(page.locator('[data-sum-param="600"] [data-status]')).toHaveText('Confirmed');
    await shot(page, testInfo, 'wizard-summary');
    await page.locator('[data-action="finish"]').click();
    await expect(page).toHaveURL(/#\/home/);
    expect(await page.evaluate(() => window.__hmi.store.get('settings').firstStartDone)).toBe(true);
  });

  test('from Service: the tile at L3, the password step again, leaving asks', async ({ page }) => {
    await open(page, 'screen/service', { level: 3 });
    await page.evaluate(() => window.__hmi.store.set('settings', { firstStartDone: true }));
    await page.evaluate(() => window.__hmi.go('screen/root'));
    await page.evaluate(() => window.__hmi.go('screen/service'));
    await page.locator('[data-id="wizard"]').click();
    await expect(page.locator('[data-wizard="password"]')).toBeVisible();
    await expect(page.locator('.title-bar [data-action="back"]')).toHaveCount(1);
    await page.evaluate(() => window.__hmi.ctx.back());
    const modal = page.locator('.modal').last();
    await expect(modal).toContainText('Leave the setup wizard?');
    await modal.locator('[data-action="ok"]').click();
    await expect(page).toHaveURL(/#\/screen\/service/);
  });
});
