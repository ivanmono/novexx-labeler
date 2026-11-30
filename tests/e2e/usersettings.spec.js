import { test, expect } from '@playwright/test';
import { open, shot, hideDev } from './helpers.js';

// P3-15 User Settings (tree usersettings, params 618-627): the password policy as a standard list.
// 618 is writable at L3; 619-627 have write level 4 and show locked at L3 (open point #15), editable
// inside an L4 session. The policy drives the Create New User rules (P3-14).
const LOCKED_AT_L3 = [619, 620, 621, 622, 623, 624, 625, 626, 627];

test.describe('user settings (P3-15)', () => {
  test('L3: 618 editable, 619-627 locked with the lock and "needs level 4"', async ({ page }, testInfo) => {
    await open(page, 'screen/usersettings', { level: 3 });
    await hideDev(page);
    await expect(page.locator('[data-row="618"]')).not.toHaveAttribute('data-action', 'locked');
    for (const id of LOCKED_AT_L3) {
      const row = page.locator(`[data-row="${id}"]`);
      if (!(await row.count())) continue; // 627 only shows while Active Directory is on
      await expect(row).toHaveAttribute('data-action', 'locked');
      await expect(row).toHaveAttribute('data-need-level', '4');
    }
    await page.locator('[data-row="621"]').click();
    await expect(page.locator('.toast').last()).toContainText('level 4');
    await shot(page, testInfo, 'usersettings-L3');
  });

  test('L4 session: the policy rows open their editors', async ({ page }) => {
    await open(page, 'screen/usersettings', { level: 4 });
    await expect(page.locator('[data-row="621"]')).toHaveAttribute('data-action', 'edit');
    await page.locator('[data-row="621"]').click();
    await expect(page.locator('[data-sheet] [data-numeric-field]')).toBeVisible();
  });

  test('the policy drives the rules on Create New User', async ({ page }) => {
    await open(page, 'screen/usersettings', { level: 4 });
    await page.evaluate(() => {
      const { ctx } = window.__hmi;
      ctx.setParam(621, 10);
      ctx.setParam(624, false);
      window.__hmi.go('screen/createuser');
    });
    await expect(page.locator('[data-rule="length"]')).toContainText('10+');
    await expect(page.locator('[data-rule="symbol"]')).toHaveCount(0);
  });
});
