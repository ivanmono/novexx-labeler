import { test, expect } from '@playwright/test';
import { open, shot, hideDev } from './helpers.js';

// P3-17 Secure Code (docx §8.15): explanation first, two paths (request / enter), request confirmed
// (limited), L4 for 902 minutes with "open until" on screen and in the status bar, every opening
// and closing logged, data erase as its own destructive flow, visible from any level.
const pad = async (page, keys) => {
  for (const k of keys) await page.locator(`[data-keys] [data-key="${k}"]`).click();
};
const requestCode = async (page) => {
  await page.locator('[data-action="request"]').click();
  await page.locator('.modal').last().locator('[data-action="ok"]').click();
  await expect(page.locator('[data-secure="request"]')).toBeVisible();
  return page.evaluate(() => {
    const req = window.__hmi.store.get('settings').secure.requests.at(-1);
    return { id: req.id, code: document.querySelector('[data-demo-code]').textContent.match(/\d{8}/)[0] };
  });
};

test.describe('secure code (P3-17)', () => {
  test('visible at level 0: explanation first, two paths, device-only, closed state', async ({ page }, testInfo) => {
    await open(page, 'screen/securecode', { level: 0 });
    await hideDev(page);
    const explain = page.locator('[data-secure-explain]');
    await expect(explain).toContainText('PID service can open level 4');
    await expect(page.locator('[data-device-only]')).toHaveText('On this device only');
    await expect(page.locator('[data-secure-state="closed"]')).toBeVisible();
    await expect(page.locator('[data-action="request"]')).toContainText('Request a code');
    await expect(page.locator('[data-action="enter"]')).toContainText('Enter the code');
    await expect(page.locator('[data-action="erase"]')).toHaveCount(0);
    // explanation comes before the actions in the reading order
    const order = await page.evaluate(() => {
      const a = document.querySelector('[data-secure-explain]');
      const b = document.querySelector('[data-action="request"]');
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    });
    expect(order).toBeTruthy();
    await shot(page, testInfo, 'securecode-overview');
  });

  test('request: confirmed with the limit, QR with machine data and request number, logged', async ({ page }, testInfo) => {
    await open(page, 'screen/securecode', { level: 3 });
    await hideDev(page);
    await expect(page.locator('[data-action="request"]')).toContainText('3 of 3 requests left today');
    await page.locator('[data-action="request"]').click();
    await expect(page.locator('.modal').last()).toContainText('3 of 3 left today');
    await page.locator('.modal').last().locator('[data-action="ok"]').click();
    await expect(page.locator('[data-qr]')).toBeVisible();
    await expect(page.locator('[data-req-id]')).toHaveText(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    await expect(page.locator('[data-qr-contains]')).toContainText('SN 1043');
    const log = await page.evaluate(() => window.__hmi.store.get('logs').at(-1));
    expect(log.type).toBe('secure');
    await shot(page, testInfo, 'securecode-request');
  });

  test('requests stop at the daily limit', async ({ page }) => {
    await open(page, 'screen/securecode', { level: 3 });
    await page.evaluate(() => window.__hmi.store.setParam(901, 1));
    await page.evaluate(() => window.__hmi.go('screen/root'));
    await page.evaluate(() => window.__hmi.go('screen/securecode'));
    await requestCode(page);
    await page.evaluate(() => window.__hmi.ctx.back());
    await page.locator('[data-action="request"]').click();
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator('.toast').last()).toContainText('No requests left today');
  });

  test('a valid code opens L4 until hh:mm, on screen and in the status bar; close logs it', async ({ page }, testInfo) => {
    await open(page, 'screen/securecode', { level: 1 });
    await hideDev(page);
    const { code } = await requestCode(page);
    await page.locator('[data-secure="request"] [data-action="enter"]').click();
    await pad(page, ['1', '2', '3', '4', '5', '6', '7', '8']);
    await page.locator('[data-keys] [data-key="↵"]').click();
    await expect(page.locator('[data-error]')).toContainText('does not match');
    await pad(page, [...code]);
    await page.locator('[data-keys] [data-key="↵"]').click();
    await expect(page.locator('[data-secure-state="open"]')).toBeVisible();
    await expect(page.locator('[data-open-until]')).toHaveText(/until \d\d:\d\d/);
    await expect(page.locator('.status-bar [data-secure]')).toContainText('until');
    expect(await page.evaluate(() => window.__hmi.ctx.level)).toBe(4);
    await shot(page, testInfo, 'securecode-open');
    // the same code cannot be used twice
    await page.locator('[data-action="close"]').click();
    expect(await page.evaluate(() => window.__hmi.ctx.level)).toBe(1);
    const secureLogs = await page.evaluate(() => window.__hmi.store.get('logs').filter((e) => e.type === 'secure').map((e) => e.detail));
    expect(secureLogs.some((d) => /L4 opened/.test(d))).toBe(true);
    expect(secureLogs.some((d) => /L4 closed by hand/.test(d))).toBe(true);
    await page.locator('[data-action="enter"]').click();
    await pad(page, [...code]);
    await page.locator('[data-keys] [data-key="↵"]').click();
    await expect(page.locator('[data-error]')).toContainText('already used');
  });

  test('data erase: own flow while L4 is open, scope named in the confirmation', async ({ page }) => {
    await open(page, 'screen/securecode', { level: 4 });
    await page.locator('[data-action="erase"]').click();
    await expect(page.locator('[data-secure="erase"]')).toContainText('cannot be undone');
    await page.locator('[data-action="scope"][data-scope="logs"]').click();
    await page.locator('[data-action="eraseGo"]').click();
    const modal = page.locator('.modal').last();
    await expect(modal).toContainText('logs and the error history are erased');
    await expect(modal.locator('[data-action="ok"]')).toHaveClass(/bg-status-error/);
    await modal.locator('[data-action="ok"]').click();
    const counts = await page.evaluate(() => ({
      logs: window.__hmi.store.get('logs').map((e) => e.detail),
      errors: window.__hmi.store.get('errorlog').length,
    }));
    expect(counts.errors).toBe(0);
    expect(counts.logs).toEqual(['Data erase: logs and error history']); // the erase itself stays in the trail
  });
});
