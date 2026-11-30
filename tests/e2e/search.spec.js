import { test, expect } from '@playwright/test';
import { open, shot, hideDev } from './helpers.js';

// P3-20 Search (docx §8.12): from the second character, by ID or name (EN + DE), results with
// name, path and value filtered by level; empty / one character / no match / too many; a result
// opens its screen with the row highlighted; back returns to the results.
const type = async (page, keys) => {
  for (const k of keys) await page.locator(`[data-keys] [data-key="${k}"]`).click();
};

test.describe('search (P3-20)', () => {
  test('states: before typing, one character, results, no match', async ({ page }, testInfo) => {
    await open(page, 'screen/search', { level: 3 });
    await hideDev(page);
    await expect(page.locator('[data-keyboard]')).toBeVisible();
    await expect(page.locator('[data-search]')).toContainText('Search a parameter');
    await type(page, ['l']);
    await expect(page.locator('[data-search-count]')).toContainText('2 or more');
    await type(page, ['a', 'b', 'e', 'l']);
    await expect(page.locator('[data-results] [data-pid="117"]')).toBeVisible();
    const first = page.locator('[data-results] [data-action="open"]').first();
    await expect(first.locator('[data-path]')).not.toBeEmpty();
    await expect(first.locator('[data-value]')).not.toBeEmpty();
    await shot(page, testInfo, 'search-results');
    await type(page, ['q', 'q']);
    await expect(page.locator('[data-placeholder="empty"]')).toContainText('No parameter matches');
  });

  test('by ParamID through the 123 keys; German names are found too', async ({ page }) => {
    await open(page, 'screen/search', { level: 3 });
    await type(page, ['123', '1', '1', '7']);
    await expect(page.locator('[data-results] [data-action="open"]').first()).toHaveAttribute('data-pid', '117');
    for (let i = 0; i < 3; i++) await page.locator('[data-keys] [data-key="⌫"]').click();
    await page.locator('[data-keys] [data-key="abc"]').click();
    await type(page, [...'etiketten']);
    await expect(page.locator('[data-results] [data-pid="117"]')).toBeVisible();
  });

  test('too many results: the first 30 and a hint to type more', async ({ page }) => {
    await open(page, 'screen/search', { level: 3 });
    await type(page, ['e', 'r']);
    await expect(page.locator('[data-too-many]')).toContainText('Showing the first 30');
    await expect(page.locator('[data-results] [data-action="open"]')).toHaveCount(30);
  });

  test('results follow the level: L1 sees fewer than L3', async ({ page }) => {
    await open(page, 'screen/search', { level: 3 });
    await type(page, ['e', 'n']);
    const l3 = await page.locator('[data-search-count]').textContent();
    await page.evaluate(() => window.__hmi.set('level', '1'));
    await expect(page.locator('[data-search-count]')).not.toHaveText(l3);
  });

  test('a result opens its screen with the row highlighted; back returns to the results', async ({ page }) => {
    await open(page, 'screen/search', { level: 3 });
    await type(page, [...'label']);
    await page.locator('[data-keys] [data-key="↵"]').click();
    await page.locator('[data-results] [data-pid="117"]').click();
    await expect(page).toHaveURL(/#\/screen\/(stop|label)/);
    await expect(page.locator('[data-highlight] [data-row="117"]')).toBeVisible();
    await page.evaluate(() => window.__hmi.ctx.back());
    await expect(page).toHaveURL(/#\/screen\/search/);
    await expect(page.locator('[data-search-field] [data-entry]')).toHaveText('label');
    await expect(page.locator('[data-results] [data-pid="117"]')).toBeVisible();
    await expect(page.locator('[data-keyboard]')).toHaveCount(0);
  });
});
