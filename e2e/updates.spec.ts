import { expect, test } from '@playwright/test';
import { newOwner, registeredPage } from './support/owners.js';

test('R2: an owner posts a text update and sees it in their feed', async ({ browser }) => {
  const page = await registeredPage(browser, newOwner('Ola'));
  await page
    .getByLabel('Share an update about your cat')
    .fill('Mochi found the sunny spot.\nAgain.');
  await page.getByRole('button', { name: 'Post update' }).click();
  await expect(page.getByRole('status')).toHaveText('Your update has been posted.');
  await expect(page.locator('article.update .update-text').first()).toHaveText(
    'Mochi found the sunny spot.\nAgain.',
  );
});

test('A4: an update containing only whitespace is rejected with an explanation; no post is created', async ({
  browser,
}) => {
  const page = await registeredPage(browser, newOwner('Pip'));
  await page.getByLabel('Share an update about your cat').fill('   \n   ');
  await page.getByRole('button', { name: 'Post update' }).click();
  await expect(
    page.getByText('Write something before posting. An update cannot be blank.'),
  ).toBeVisible();
  await page.goto('/');
  await expect(
    page.getByText('Nothing here yet. Post an update, or connect with other owners to see theirs.'),
  ).toBeVisible();
  await expect(page.locator('article.update')).toHaveCount(0);
});

test('A18: an update over 2,000 characters is rejected and keeps the draft', async ({
  browser,
}) => {
  const page = await registeredPage(browser, newOwner('Quin'));
  const long = 'm'.repeat(2001);
  await page.getByLabel('Share an update about your cat').fill(long);
  await page.getByRole('button', { name: 'Post update' }).click();
  await expect(
    page.getByText('Updates can be at most 2,000 characters. This one has 2,001.'),
  ).toBeVisible();
  await expect(page.getByLabel('Share an update about your cat')).toHaveValue(long);
  await expect(page.locator('article.update')).toHaveCount(0);
});
