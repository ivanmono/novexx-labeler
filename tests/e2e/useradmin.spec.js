import { test, expect } from '@playwright/test';
import { open, shot, hideDev } from './helpers.js';

// P3-16b User Management, L3 face (docx §8.14). L3 = m.mustermann (u1). Seed: s.operator L1,
// a.supervisor L2, service.pid L3, old.account L1 disabled.
const row = (page, name) => page.locator(`[data-user-row="${name}"]`);
const userOf = (page, name) => page.evaluate((n) => window.__hmi.store.get('users').find((u) => u.name === n), name);
const pad = async (page, keys) => {
  for (const k of keys) await page.locator(`[data-keys] [data-key="${k}"]`).click();
};

test.describe('user management, L3 face (P3-16b)', () => {
  test('list: enabled accounts, you marked, disabled in their own section, never deleted', async ({ page }, testInfo) => {
    await open(page, 'screen/usermanage', { level: 3 });
    await hideDev(page);
    await expect(page.locator('[data-mgmt="admin"]')).toBeVisible();
    await expect(page.locator('[data-users-enabled] [data-user-row]')).toHaveCount(4);
    await expect(row(page, 'm.mustermann')).toContainText('you');
    await expect(page.locator('[data-users-disabled] [data-user-row="old.account"]')).toBeVisible();
    await expect(row(page, 'service.pid')).toHaveAttribute('data-readonly', 'true');
    await shot(page, testInfo, 'useradmin-list');
  });

  test('edit an L2 account: level, auto log-off, language apply at once and are logged', async ({ page }, testInfo) => {
    await open(page, 'screen/usermanage', { level: 3 });
    await hideDev(page);
    await row(page, 'a.supervisor').click();
    await expect(page.locator('[data-mgmt="user"]')).toHaveAttribute('data-editable', 'true');
    await page.locator('[data-field="level"][data-value="1"]').click();
    await page.locator('[data-field="logoff"][data-value="60"]').click();
    await page.locator('[data-field="language"][data-value="502"]').click();
    const u = await userOf(page, 'a.supervisor');
    expect(u).toMatchObject({ level: 1, autoLogoffMin: 60, language: 502 });
    expect(await page.evaluate(() => window.__hmi.store.get('logs').at(-1).type)).toBe('user');
    await shot(page, testInfo, 'useradmin-user');
    await page.evaluate(() => window.__hmi.ctx.back());
    await expect(page.locator('[data-mgmt="admin"]')).toBeVisible();
  });

  test('another L3 account is read-only; an L4 session may edit it', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 3 });
    await row(page, 'service.pid').click();
    await expect(page.locator('[data-mgmt="user"]')).toHaveAttribute('data-editable', 'false');
    await expect(page.locator('[data-readonly-note]')).toBeVisible();
    await page.locator('[data-field="logoff"][data-value="5"]').click();
    await expect(page.locator('.toast').last()).toContainText('only an L4 session');
    expect((await userOf(page, 'service.pid')).autoLogoffMin).toBe(30);
    await page.evaluate(() => window.__hmi.ctx.elevate(30));
    await row(page, 'service.pid').click();
    await expect(page.locator('[data-mgmt="user"]')).toHaveAttribute('data-editable', 'true');
  });

  test('own account: level locked, password change uses the own flow', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 3 });
    await row(page, 'm.mustermann').click();
    await expect(page.locator('[data-field="level"][role="radio"]').first()).toHaveAttribute('data-locked', 'true');
    await page.locator('[data-mgmt="user"] [data-action="password"]').click();
    await expect(page.locator('[data-mgmt="password"]')).toHaveAttribute('data-step', 'current');
  });

  test('set a new password for another account; first-login change flagged', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 3 });
    await row(page, 's.operator').click();
    await page.locator('[data-mgmt="user"] [data-action="password"]').click();
    await expect(page.locator('[data-mgmt="reset"]')).toHaveAttribute('data-step', 'new');
    const pw = ['a', 'b', '⇧', 'C', '123', '1', '!', '9'];
    await pad(page, pw);
    await page.locator('[data-keys] [data-key="↵"]').click();
    await expect(page.locator('[data-mgmt="reset"]')).toHaveAttribute('data-step', 'repeat');
    await pad(page, pw);
    await page.locator('[data-keys] [data-key="↵"]').click();
    await expect(page.locator('.toast').last()).toContainText('New password set for s.operator');
    const u = await userOf(page, 's.operator');
    expect(u.password).toBe('abC1!9');
    expect(u.mustChangePassword).toBe(true);
    await expect(page.locator('[data-mgmt="user"]')).toContainText('must change it at next login');
  });

  test('black- and white-list as ParamID entry; an ID only in one list', async ({ page }, testInfo) => {
    await open(page, 'screen/usermanage', { level: 3 });
    await hideDev(page);
    await row(page, 's.operator').click();
    await page.locator('[data-action="addId"][data-which="blacklist"]').click();
    await pad(page, ['1', '1', '7']);
    await expect(page.locator('[data-id-preview]')).toContainText('Label Length');
    await shot(page, testInfo, 'useradmin-id');
    await page.locator('[data-keys] [data-key="↵"]').click();
    await expect(page.locator('[data-idlist="blacklist"] [data-pid="117"]')).toBeVisible();
    await page.locator('[data-action="addId"][data-which="whitelist"]').click();
    await pad(page, ['1', '1', '7']);
    await page.locator('[data-keys] [data-key="↵"]').click();
    await expect(page.locator('[data-error]')).toContainText('other list');
    await page.locator('[data-keys] [data-key="⌫"]').click();
    await page.locator('[data-keys] [data-key="⌫"]').click();
    await page.locator('[data-keys] [data-key="⌫"]').click();
    await pad(page, ['9', '9', '9', '9']);
    await page.locator('[data-keys] [data-key="↵"]').click();
    await expect(page.locator('[data-error]')).toContainText('no parameter 9999');
    await page.evaluate(() => window.__hmi.ctx.back());
    await page.locator('[data-idlist="blacklist"] [data-pid="117"]').click();
    await expect(page.locator('[data-idlist="blacklist"] [data-pid="117"]')).toHaveCount(0);
    expect((await userOf(page, 's.operator')).blacklist).toEqual([]);
  });

  test('disable and enable an account (never deleted)', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 3 });
    await row(page, 'a.supervisor').click();
    await page.locator('[data-action="disable"]').click();
    await page.locator('.modal').last().locator('[data-action="ok"]').click();
    expect((await userOf(page, 'a.supervisor')).enabled).toBe(false);
    await page.evaluate(() => window.__hmi.ctx.back());
    await page.locator('[data-users-disabled] [data-user-row="a.supervisor"] [data-action="enable"]').click();
    expect((await userOf(page, 'a.supervisor')).enabled).toBe(true);
    expect(await page.evaluate(() => window.__hmi.store.get('users').length)).toBe(5);
  });

  test('a level change mid-session switches the face', async ({ page }) => {
    await open(page, 'screen/usermanage', { level: 3 });
    await expect(page.locator('[data-mgmt="admin"]')).toBeVisible();
    await page.evaluate(() => window.__hmi.set('level', '2'));
    await expect(page.locator('[data-mgmt="own"]')).toBeVisible();
    await page.evaluate(() => window.__hmi.set('level', '3'));
    await expect(page.locator('[data-mgmt="admin"]')).toBeVisible();
  });
});
