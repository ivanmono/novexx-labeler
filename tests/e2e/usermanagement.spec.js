import { test, expect } from '@playwright/test';
import { open, shot, hideDev } from './helpers.js';

// P3-16a User Management, L1/L2 face (docx §8.14): own account only — change password, temporary
// language (says when it resets: log-out, not kept over a restart), disable own role (confirmed,
// logs out). L1 = s.operator (password 1111), L2 = a.supervisor (2222) from the seed.
const keys = async (page, list) => {
  for (const k of list) await page.locator(`[data-keys] [data-key="${k}"]`).click();
};
const enter = (page) => page.locator('[data-keys] [data-key="↵"]').click();
const toNumpad = (page) => page.locator('[data-mgmt="password"] [data-action="mode"]').click();

test.describe('user management, own account (P3-16a)', () => {
  test('L1: own account, password date, three actions', async ({ page }, testInfo) => {
    await open(page, 'screen/usermanage', { level: 1 });
    await hideDev(page);
    await expect(page.locator('[data-mgmt="own"]')).toBeVisible();
    await expect(page.locator('[data-account-name]')).toHaveText('s.operator');
    await expect(page.locator('[data-pw-changed]')).toContainText('18.06.2026');
    await expect(page.locator('[data-action="changePassword"]')).toBeVisible();
    await expect(page.locator('[data-action="disable"]')).toBeVisible();
    await expect(page.locator('[data-lang-note]')).toContainText('until you log out');
    await expect(page.locator('[data-lang-note]')).toContainText('Not kept over a restart');
    await shot(page, testInfo, 'usermanage-L1');
  });

  test('temporary language: switches now, says it resets, gone after log-out', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 2 });
    await page.locator('[data-action="lang"][data-lang="de"]').click();
    await expect(page.locator('[data-temp-language]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-lang-note]')).toContainText('Abmeldung');
    // the HMI language parameter is untouched: the change is per session
    expect(await page.evaluate(() => window.__hmi.store.getParam(500))).toBe(501);
    await page.evaluate(() => window.__hmi.ctx.logout({ silent: true }));
    expect(await page.evaluate(() => window.__hmi.get('lang'))).toBe('en');
  });

  test('change password: wrong current, rules, repeat mismatch, then saved', async ({ page }, testInfo) => {
    await open(page, 'screen/usermanage', { level: 1 });
    await page.locator('[data-action="changePassword"]').click();
    await expect(page.locator('[data-mgmt="password"]')).toHaveAttribute('data-step', 'current');
    await toNumpad(page);
    await keys(page, ['9', '9', '9', '9']);
    await enter(page);
    await expect(page.locator('[data-error]')).toContainText('not right');
    await keys(page, ['1', '1', '1', '1']);
    await enter(page);
    await expect(page.locator('[data-mgmt="password"]')).toHaveAttribute('data-step', 'new');
    await toNumpad(page); // back to letters
    await keys(page, ['a', 'b']);
    await enter(page);
    await expect(page.locator('[data-error]')).toContainText('does not meet');
    await expect(page.locator('[data-rule="capital"]')).toHaveAttribute('data-met', 'false');
    await keys(page, ['⇧', 'C', '123', '1', '!', '9']);
    await expect(page.locator('[data-pw-rules]')).toHaveAttribute('data-ok', 'true');
    await shot(page, testInfo, 'usermanage-newpw');
    await enter(page);
    await expect(page.locator('[data-mgmt="password"]')).toHaveAttribute('data-step', 'repeat');
    await keys(page, ['x']);
    await enter(page);
    await expect(page.locator('[data-error]')).toContainText('differ');
    await keys(page, ['a', 'b', '⇧', 'C', '123', '1', '!', '9']);
    await enter(page);
    await expect(page.locator('.toast').last()).toContainText('Password changed');
    await expect(page.locator('[data-mgmt="own"]')).toBeVisible();
    const u = await page.evaluate(() => window.__hmi.store.get('users').find((x) => x.name === 's.operator'));
    expect(u.password).toBe('abC1!9');
    expect(u.passwordHistory[0]).toBe('1111');
  });

  test('back during the password change returns to the overview', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 1 });
    await page.locator('[data-action="changePassword"]').click();
    await page.evaluate(() => window.__hmi.ctx.back());
    await expect(page.locator('[data-mgmt="own"]')).toBeVisible();
  });

  test('an earlier password is blocked when User Settings 620 says so', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 2 });
    await page.evaluate(() => {
      const { store } = window.__hmi;
      store.setParam(620, 3);
      store.setParam(621, 4);
      store.setParam(622, false);
      store.setParam(623, false);
      store.setParam(624, false);
      store.replace('users', store.get('users').map((u) => (u.name === 'a.supervisor' ? { ...u, passwordHistory: ['5555'] } : u)));
    });
    await page.locator('[data-action="changePassword"]').click();
    await toNumpad(page);
    await keys(page, ['2', '2', '2', '2']);
    await enter(page);
    await keys(page, ['5', '5', '5', '5']);
    await enter(page);
    await expect(page.locator('[data-error]')).toContainText('last 3 passwords');
  });

  test('disable my account: confirmed with the log-out warning, then logged out and disabled', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 2 });
    await page.locator('[data-action="disable"]').click();
    const modal = page.locator('.modal').last();
    await expect(modal).toContainText('logged out at once');
    await expect(modal.locator('[data-action="ok"]')).toHaveClass(/bg-status-error/);
    await modal.locator('[data-action="ok"]').click();
    expect(await page.evaluate(() => window.__hmi.ctx.level)).toBe(0);
    const u = await page.evaluate(() => window.__hmi.store.get('users').find((x) => x.name === 'a.supervisor'));
    expect(u.enabled).toBe(false);
  });
});
