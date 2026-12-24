import { expect, test } from '@playwright/test';
import { newOwner, openAccountMenu, registeredPage } from './support/owners.js';

test('the home page greets the owner, counts characters and closes its menu', async ({
  browser,
}) => {
  const page = await registeredPage(browser, newOwner('Uma'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /^Good (morning|afternoon|evening), Uma\.$/,
  );

  const counter = page.locator('.compose small');
  await expect(counter).toHaveText('0 / 2,000');
  await page.getByLabel('Share an update').fill('Hi 🐈 ');
  await expect(counter).toHaveText('4 / 2,000');
  await page.getByLabel('Share an update').fill('a'.repeat(2001));
  await expect(counter).toHaveText('2,001 / 2,000');
  await expect(counter).toHaveClass('over');

  const signOut = page.getByRole('button', { name: 'Sign out' });
  await openAccountMenu(page);
  await expect(signOut).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(signOut).toBeHidden();
  await openAccountMenu(page);
  await page.getByRole('heading', { name: 'Your feed' }).click();
  await expect(signOut).toBeHidden();
});
