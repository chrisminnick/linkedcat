import { expect, test, type Page } from '@playwright/test';
import { openAccountMenu } from './support/owners.js';

const owner = { email: `a10-${Date.now()}@example.com`, password: 'Whiskers9', name: 'Pat' };

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your feed' })).toBeVisible();
}

test('A10: an owner edits their profile and it persists after signing out and back in', async ({
  page,
}) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByLabel('Display name').fill(owner.name);
  await page.getByRole('button', { name: 'Create account' }).click();
  await signIn(page);

  await openAccountMenu(page);
  await page.getByRole('link', { name: 'Edit profile' }).click();
  await page.getByLabel('Owner name').fill('Pat Purrington');
  await page.getByLabel('State').selectOption('OR');
  await page.getByLabel('City').fill('Portland');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('status')).toHaveText('Your profile has been saved.');

  for (const cat of ['Biscuit', 'Pepper', 'Mochi']) {
    await page.getByLabel("Cat's name").fill(cat);
    await page.getByRole('button', { name: 'Add cat' }).click();
    await expect(page.getByRole('status')).toHaveText('Your cats have been updated.');
  }
  await page.getByRole('button', { name: 'Remove Pepper' }).click();
  await expect(page.locator('ul.cats li')).toHaveText([/Biscuit/, /Mochi/]);

  // A state without a city is explained and nothing is saved.
  await page.getByLabel('City').fill('');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Enter a city for your state.')).toBeVisible();

  await openAccountMenu(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page);
  await openAccountMenu(page);
  await expect(page.getByText('Signed in as Pat Purrington')).toBeVisible();
  await page.getByRole('link', { name: 'Edit profile' }).click();
  await expect(page.getByLabel('Owner name')).toHaveValue('Pat Purrington');
  await expect(page.getByLabel('State')).toHaveValue('OR');
  await expect(page.getByLabel('City')).toHaveValue('Portland');
  await expect(page.locator('ul.cats li')).toHaveText([/Biscuit/, /Mochi/]);
});
