import { test, expect } from '@playwright/test';
import { open, shot, hideDev } from './helpers.js';

// P3-19 Reporting QR (docx §8.11): QR >= 200 px from the URL template (906), plain text on what
// scanning does and what is shared, rebuilt when the data changes, preview marker, L1.
test.describe('reporting QR (P3-19)', () => {
  test('L1: QR of 248 px, what scanning does, the shared data and the link', async ({ page }, testInfo) => {
    await open(page, 'screen/reportingqr', { level: 1 });
    await hideDev(page);
    const qr = page.locator('[data-qr]');
    await expect(qr).toBeVisible();
    expect((await qr.boundingBox()).width).toBeGreaterThanOrEqual(200);
    await expect(page.locator('[data-preview]')).toHaveText('Preview');
    await expect(page.locator('[data-rqr-explain]')).toContainText('opens the PID service report form');
    await expect(page.locator('[data-rqr-fields] [data-field="serial"]')).toContainText('SN 1043');
    await expect(page.locator('[data-rqr-url]')).toHaveText('https://partner.pid-group.example/report?sn=SN1043&type=XLS224&fw=0.01');
    await page.locator('[data-action="templateLocked"]').click();
    await expect(page.locator('.toast').last()).toContainText('level 3');
    await shot(page, testInfo, 'reportingqr');
  });

  test('the code is rebuilt when the template (906) changes', async ({ page }) => {
    await open(page, 'screen/reportingqr', { level: 3 });
    const before = await page.locator('[data-qr]').innerHTML();
    await page.evaluate(() => window.__hmi.ctx.setParam(906, 'https://x.example/r?s={serial}'));
    await expect(page.locator('[data-rqr-url]')).toHaveText('https://x.example/r?s=SN1043');
    expect(await page.locator('[data-qr]').innerHTML()).not.toBe(before);
    await expect(page.locator('[data-rqr-fields] [data-field]')).toHaveCount(1);
  });

  test('L3 edits the template from here', async ({ page }) => {
    await open(page, 'screen/reportingqr', { level: 3 });
    await page.locator('[data-action="template"]').click();
    await expect(page.locator('[data-sheet] [data-text-field]')).toBeVisible();
  });

  test('no serial number: a note instead of the code', async ({ page }) => {
    await open(page, 'screen/reportingqr', { level: 1 });
    await page.evaluate(() => window.__hmi.store.set('machine', (m) => ({ ...m, identity: { ...m.identity, serial: '' } })));
    await expect(page.locator('[data-qr-missing]')).toContainText('Serial number');
    await expect(page.locator('[data-qr]')).toHaveCount(0);
  });
});
