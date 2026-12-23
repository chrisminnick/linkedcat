import { expect, test } from '@playwright/test';
import { newOwner, registeredPage } from './support/owners.js';

test('A19: an owner edits and then deletes their own update', async ({ browser }) => {
  const page = await registeredPage(browser, newOwner('Rex'));
  const box = page.getByLabel('Share an update about your cat');
  await box.fill('Sardine napped all day.');
  await page.getByRole('button', { name: 'Post update' }).click();

  await page.getByRole('link', { name: 'Edit this update' }).click();
  await page.getByLabel('Update').fill('   ');
  await page.getByRole('button', { name: 'Save update' }).click();
  await expect(
    page.getByText('Write something before posting. An update cannot be blank.'),
  ).toBeVisible();

  await page.getByLabel('Update').fill('Sardine napped all day, then demanded dinner.');
  await page.getByRole('button', { name: 'Save update' }).click();
  await expect(page.getByRole('status')).toHaveText('Your update has been saved.');
  await expect(page.locator('article.update .update-text')).toHaveText(
    'Sardine napped all day, then demanded dinner.',
  );

  await page.getByRole('button', { name: 'Delete this update' }).click();
  await expect(page.getByRole('status')).toHaveText('Your update has been deleted.');
  await expect(page.locator('article.update')).toHaveCount(0);
});
