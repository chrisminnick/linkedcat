import { expect, test } from '@playwright/test';
import { newOwner, registeredPage } from './support/owners.js';

test('A3 filter + A5 + A27: filter listings by category; no results offers a way to clear the filter', async ({
  browser,
}) => {
  const page = await registeredPage(browser, newOwner('Ivy'));
  const stamp = Date.now();
  const sitter = `Cozy Sitters ${stamp}`;
  const toy = `Feather Wand ${stamp}`;

  const listings: [string, string, string, string][] = [
    [sitter, 'Pet sitting & boarding', 'OR', 'Portland'],
    [toy, 'Toys & enrichment', '', ''],
  ];
  for (const [name, category, state, city] of listings) {
    await page.goto('/listings/new');
    await page.getByLabel('Name').fill(name);
    await page.getByLabel('Category').selectOption({ label: category });
    await page.getByLabel('Description').fill(`All about ${name}.`);
    if (state) {
      await page.getByLabel('State').selectOption(state);
      await page.getByLabel('City').fill(city);
    }
    await page.getByRole('button', { name: 'Create listing' }).click();
    await expect(page.getByRole('status')).toHaveText('Your listing has been created.');
  }

  await page.getByRole('link', { name: 'Listings', exact: true }).click();
  await page.getByLabel('Category').selectOption({ label: 'Pet services' });
  await page.getByRole('button', { name: 'Filter' }).click();
  const result = page.locator('article.listing-summary').filter({ hasText: sitter });
  await expect(result).toContainText('Pet services › Pet sitting & boarding');
  await expect(result).toContainText('Portland, Oregon');
  await expect(page.locator('article.listing-summary').filter({ hasText: toy })).toHaveCount(0);

  await page.getByLabel('Category').selectOption({ label: 'Pet products › Litter & hygiene' });
  await page.getByRole('button', { name: 'Filter' }).click();
  await expect(page.getByText('No listings in Pet products › Litter & hygiene yet.')).toBeVisible();
  await page.getByRole('link', { name: 'Clear filter' }).click();
  await expect(page).toHaveURL(/\/listings$/);
  await expect(page.locator('article.listing-summary').filter({ hasText: toy })).toHaveCount(1);
  await expect(page.locator('article.listing-summary').filter({ hasText: sitter })).toHaveCount(1);
});
