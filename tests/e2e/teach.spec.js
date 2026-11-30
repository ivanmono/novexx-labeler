import { test, expect } from '@playwright/test';
import { open } from './helpers.js';

// P2-10 follow-up: Sensor Teaching (801) and Teach Label Length (802) feed labels, so they confirm
// first like the other machine-moving actions, are refused while the machine runs, and 802 writes
// the measured length into Label Length (117).
test.describe('teaching actions (801 / 802)', () => {
  test('802: confirmed, pressed while asking, then the measured length is written to 117', async ({ page }) => {
    await open(page, 'screen/label', { level: 2 });
    const btn = page.locator('[data-row="802"]');
    await btn.click();
    const modal = page.locator('.modal').last();
    await expect(modal).toContainText('measures their length');
    await expect(btn).toHaveAttribute('data-armed', 'true');
    await modal.locator('[data-action="ok"]').click();
    await expect(page.locator('.toast').last()).toContainText('Label length taught');
    const v = await page.evaluate(() => window.__hmi.store.getParam(117));
    expect(v).toBeGreaterThan(82.2);
    expect(v).toBeLessThan(82.6);
    await expect(page.locator('[data-row="117"] [data-value]')).toContainText('82');
    const log = await page.evaluate(() => window.__hmi.store.get('logs').at(-1));
    expect(log.type).toBe('param');
  });

  test('801: confirmed, then the sensor is taught', async ({ page }) => {
    await open(page, 'screen/label', { level: 2 });
    await page.locator('[data-row="801"]').click();
    await expect(page.locator('.modal').last()).toContainText('gap sensor');
    await page.locator('.modal').last().locator('[data-action="ok"]').click();
    await expect(page.locator('.toast').last()).toContainText('Sensor taught');
  });

  test('refused while the machine runs; cancel changes nothing', async ({ page }) => {
    await open(page, 'screen/label', { level: 2, state: 'run' });
    await page.locator('[data-row="802"]').click();
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator('.toast').last()).toHaveAttribute('data-kind', 'reject');
    await page.evaluate(() => window.__hmi.set('state', 'pause'));
    await page.locator('[data-row="802"]').click();
    await page.locator('.modal').last().locator('[data-action="cancel"]').click();
    expect(await page.evaluate(() => window.__hmi.store.getParam(117))).toBe(80);
  });
});
