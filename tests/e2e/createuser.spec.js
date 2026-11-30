import { test, expect } from '@playwright/test';
import { open, shot, hideDev } from './helpers.js';

// P3-14 Create New User (docx §8.13): five fields, live password rules from User Settings, Save only
// when every rule is met, duplicate names inline, grantable levels only, Cancel warns; L3.
const press = async (page, keys) => {
  for (const k of keys) await page.locator(`[data-keys] [data-key="${k}"]`).click();
};
const typeName = async (page, name) => {
  await page.locator('[data-edit="name"]').click();
  await press(page, [...name]);
  await page.locator('[data-keys] [data-key="↵"]').click();
};
test.describe('create new user (P3-14)', () => {
  test('form with five fields; Save blocked until valid; levels limited to the creator', async ({ page }, testInfo) => {
    await open(page, 'screen/createuser', { level: 3 });
    await hideDev(page);
    for (const f of ['name', 'password', 'level', 'logoff', 'language'])
      await expect(page.locator(`[data-field-${f}]`)).toBeVisible();
    await expect(page.locator('[data-field-level] [role="radio"]')).toHaveCount(3);
    await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'blocked');
    await page.locator('[data-action="saveBlocked"]').click();
    await expect(page.locator('.toast').last()).toContainText('Enter a user name');
    await expect(page.locator('[data-field-name] [data-error]')).toContainText('Enter a user name');
    await shot(page, testInfo, 'createuser-empty');
  });

  test('live password rules from User Settings; duplicate name inline; save adds the user', async ({ page }, testInfo) => {
    await open(page, 'screen/createuser', { level: 3 });
    await hideDev(page);
    // the rules follow 621-625: switch the symbol rule off
    await page.evaluate(() => window.__hmi.store.setParam(624, false));
    await page.evaluate(() => window.__hmi.go('screen/root'));
    await page.evaluate(() => window.__hmi.go('screen/createuser'));
    await expect(page.locator('[data-rule="symbol"]')).toHaveCount(0);
    await page.evaluate(() => window.__hmi.store.setParam(624, true));
    await page.evaluate(() => window.__hmi.go('screen/root'));
    await page.evaluate(() => window.__hmi.go('screen/createuser'));

    await page.locator('[data-edit="name"]').click();
    await press(page, [...'s.operator']);
    await expect(page.locator('[data-field-name] [data-error]')).toContainText('already exists');
    await page.locator('[data-keys] [data-key="⌫"]').click();
    await page.locator('[data-keys] [data-key="123"]').click();
    await press(page, ['2']);
    await expect(page.locator('[data-field-name] [data-error]')).toHaveText('');
    await page.locator('[data-keys] [data-key="↵"]').click();

    await page.locator('[data-edit="password"]').click();
    await expect(page.locator('[data-keyboard]')).toBeVisible();
    await press(page, ['a', 'b']);
    await expect(page.locator('[data-rule="small"]')).toHaveAttribute('data-met', 'true');
    await expect(page.locator('[data-rule="capital"]')).toHaveAttribute('data-met', 'false');
    await shot(page, testInfo, 'createuser-password');
    await press(page, ['⇧', 'C', '123', '1', '!', '9']);
    await expect(page.locator('[data-pw-rules]')).toHaveAttribute('data-ok', 'true');
    await page.locator('[data-keys] [data-key="↵"]').click();

    await page.locator('[data-field="level"][data-value="2"]').click();
    await page.locator('[data-field="logoff"][data-value="30"]').click();
    await page.locator('[data-field="language"][data-value="502"]').click();
    await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'ready');
    await shot(page, testInfo, 'createuser-ready');
    await page.locator('[data-action="save"]').click();
    await expect(page.locator('.toast').last()).toContainText('s.operato2');
    await expect(page).toHaveURL(/screen\/usermgmt/);
    const u = await page.evaluate(() => window.__hmi.store.get('users').find((x) => x.name === 's.operato2'));
    expect(u).toMatchObject({ level: 2, autoLogoffMin: 30, language: 502, enabled: true, password: 'abC1!9' });
    const log = await page.evaluate(() => window.__hmi.store.get('logs').at(-1));
    expect(log.type).toBe('user');
  });

  test('the password toggle shows and hides the text', async ({ page }) => {
    await open(page, 'screen/createuser', { level: 3 });
    await page.locator('[data-edit="password"]').click();
    await press(page, ['q', 'w']);
    await expect(page.locator('[data-field-password] [data-field]')).toHaveText('••');
    await page.locator('[data-field-password] [data-action="toggleShow"]').click();
    await expect(page.locator('[data-field-password] [data-field]')).toHaveText('qw');
  });

  test('cancel and back warn about losing the entry', async ({ page }) => {
    await open(page, 'screen/createuser', { level: 3 });
    await typeName(page, 'temp');
    await page.locator('[data-action="cancel"]').click();
    const modal = page.locator('.modal').last();
    await expect(modal).toContainText('Discard the new user?');
    await modal.locator('[data-action="cancel"]').click(); // keep editing
    await expect(page.locator('[data-create-user]')).toBeVisible();
    await page.evaluate(() => window.__hmi.ctx.back());
    await expect(page.locator('.modal').last()).toContainText('Discard the new user?');
    await page.locator('.modal').last().locator('[data-action="ok"]').click();
    await expect(page).not.toHaveURL(/createuser/);
  });

  test('an empty form leaves without asking', async ({ page }) => {
    await open(page, 'screen/createuser', { level: 3 });
    await page.locator('[data-action="cancel"]').click();
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page).toHaveURL(/screen\/usermgmt/);
  });

  test('below L3 the form is locked', async ({ page }) => {
    await open(page, 'screen/createuser', { level: 2 });
    await expect(page.locator('[data-user-locked]')).toContainText('level 3');
  });
});
