import { expect, test } from '@playwright/test';
import { mockReadOnlyLeaderboard } from './url';

test('storefront localizes device labels when switching language and console', async ({ page }) => {
  await mockReadOnlyLeaderboard(page);
  const response = await page.goto('./?toy=clock99');
  expect(await response?.text()).not.toMatch(/id="(?:debug|debug-toggle|row-timer|route-link|focus-hint)"/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('h1')).toHaveText('Часы+99');
  await page.locator('#corner-lang').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toHaveText('Clock+99');
  await expect(page).toHaveTitle('Clock+99 — Brick Game Online');
  await page.locator('.devpick__trigger').click();
  await expect(page.locator('[data-toy="tank168"].devpick__card')).toHaveAccessibleName(/168 in 1 Tank/);
  await page.locator('[data-toy="seabattle"].devpick__card').click();
  await expect(page.locator('h1')).toHaveText('Sea Battle');
  await expect(page.locator('body')).toHaveAttribute('data-toy', 'seabattle');
  await expect(page.locator('.base__sticker')).toHaveAttribute('alt', 'Sea Battle');
  await page.locator('#corner-lang').click();
  await expect(page.locator('h1')).toHaveText('Морской бой');
});
