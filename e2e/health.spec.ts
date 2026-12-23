import { expect, test } from '@playwright/test';

test('health page loads in the browser', async ({ page }) => {
  await page.goto('/health');
  await expect(page).toHaveTitle('LinkedCat');
  await expect(page.getByRole('heading', { name: 'LinkedCat is running' })).toBeVisible();
});
