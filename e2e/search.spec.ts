import { expect, test, type Browser } from '@playwright/test';
import { openAccountMenu } from './support/owners.js';

const stamp = Date.now();
const finder = { email: `a12-finder-${stamp}@example.com`, password: 'Whiskers9', name: 'Fin' };
const target = {
  email: `a12-target-${stamp}@example.com`,
  password: 'Whiskers9',
  name: `Quill ${stamp}`,
};

async function signedInPage(browser: Browser, owner: typeof finder) {
  const page = await browser.newPage();
  await page.goto('/register');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByLabel('Display name').fill(owner.name);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your feed' })).toBeVisible();
  return page;
}

test('A12: an owner finds another owner by name, cat, city and state; no match is explained', async ({
  browser,
}) => {
  const quill = await signedInPage(browser, target);
  await openAccountMenu(quill);
  await quill.getByRole('link', { name: 'Edit profile' }).click();
  await quill.getByLabel('State').selectOption('VT');
  await quill.getByLabel('City').fill(`Montpelier${stamp}`);
  await quill.getByRole('button', { name: 'Save profile' }).click();
  await quill.getByLabel("Cat's name").fill(`Marmalade${stamp}`);
  await quill.getByRole('button', { name: 'Add cat' }).click();

  const fin = await signedInPage(browser, finder);
  for (const q of [`quill ${stamp}`, `marmalade${stamp}`, `MONTPELIER${stamp}`]) {
    await fin.getByRole('link', { name: 'Find owners' }).click();
    await fin.getByLabel('Search by owner name, cat name, city or state').fill(q);
    await fin.getByRole('button', { name: 'Search' }).click();
    await expect(fin.getByRole('link', { name: target.name })).toBeVisible();
  }
  await fin.getByLabel('Search by owner name, cat name, city or state').fill('vermont');
  await fin.getByRole('button', { name: 'Search' }).click();
  await expect(fin.getByRole('link', { name: target.name })).toBeVisible();

  await fin.getByRole('link', { name: target.name }).click();
  await expect(fin.getByRole('heading', { level: 1, name: target.name })).toBeVisible();

  await fin.getByRole('link', { name: 'Find owners' }).click();
  await fin.getByLabel('Search by owner name, cat name, city or state').fill(`nobody-${stamp}`);
  await fin.getByRole('button', { name: 'Search' }).click();
  await expect(fin.getByRole('status')).toHaveText(
    `No owners match “nobody-${stamp}”. Try a different name, city or state.`,
  );
});
