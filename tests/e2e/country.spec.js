import { test, expect } from '@playwright/test';
import { open } from './helpers.js';

// P3-18 Country Settings (tree cracountry, param 729): one read-only row, readable at L4 only.
// The tile is hidden below L4 (L4 is a time-limited session, not a role); other locked tiles stay
// visible and disabled.
test.describe('country settings (P3-18)', () => {
  test('hidden below L4 in the Users & Authentication menu', async ({ page }) => {
    await open(page, 'screen/usermgmt', { level: 3 });
    await expect(page.locator('[data-menu="usermgmt"]')).toBeVisible();
    await expect(page.locator('[data-id="cracountry"]')).toHaveCount(0);
    await expect(page.locator('[data-id="createuser"]')).toBeVisible();
  });

  test('at L4 the tile appears and the list shows 729 read-only', async ({ page }) => {
    await open(page, 'screen/usermgmt', { level: 4 });
    await expect(page.locator('[data-id="cracountry"]')).toBeVisible();
    await page.locator('[data-id="cracountry"]').click();
    const row = page.locator('[data-row="729"]');
    await expect(row).toBeVisible();
    await expect(row.locator('[data-value]')).toHaveText('No');
    await expect(row).not.toHaveAttribute('data-action', /edit|locked/);
  });

  test('the tile goes again when L4 closes', async ({ page }) => {
    await open(page, 'screen/usermgmt', { level: 4 });
    await expect(page.locator('[data-id="cracountry"]')).toBeVisible();
    await page.evaluate(() => window.__hmi.ctx.closeElevation('closed'));
    await expect(page.locator('[data-id="cracountry"]')).toHaveCount(0);
  });
});
