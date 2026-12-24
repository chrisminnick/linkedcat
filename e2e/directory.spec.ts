import { expect, test, type Browser } from '@playwright/test';
import { openAccountMenu } from './support/owners.js';

const stamp = Date.now();
const city = `Driftwood${stamp}`;
const lister = {
  email: `a13-lister-${stamp}@example.com`,
  password: 'Whiskers9',
  name: `Lex ${stamp}`,
};
const browserOwner = {
  email: `a13-browser-${stamp}@example.com`,
  password: 'Whiskers9',
  name: 'Bea',
};

async function signedInPage(browser: Browser, owner: typeof lister) {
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

test('A13: an owner browses the directory by state, then city, to a profile', async ({
  browser,
}) => {
  const lex = await signedInPage(browser, lister);
  await openAccountMenu(lex);
  await lex.getByRole('link', { name: 'Edit profile' }).click();
  await lex.getByLabel('State').selectOption('WY');
  await lex.getByLabel('City').fill(city);
  await lex.getByRole('button', { name: 'Save profile' }).click();
  await expect(lex.getByRole('status')).toHaveText('Your profile has been saved.');

  const bea = await signedInPage(browser, browserOwner);
  await bea.getByRole('link', { name: 'Find owners' }).click();
  await bea.getByRole('link', { name: 'Directory' }).click();
  await expect(bea.getByRole('heading', { name: 'Owner directory' })).toBeVisible();
  await bea.getByRole('link', { name: 'Wyoming' }).click();
  await expect(bea.getByRole('heading', { name: 'Owners in Wyoming' })).toBeVisible();
  await bea.getByRole('link', { name: city }).click();
  await expect(bea.getByRole('heading', { name: `Owners in ${city}, Wyoming` })).toBeVisible();
  await bea.getByRole('link', { name: lister.name }).click();
  await expect(bea.getByRole('heading', { level: 1, name: lister.name })).toBeVisible();
  await expect(bea.getByText(`${city}, Wyoming`)).toBeVisible();

  await bea.goto('/directory/WY/Nowhere');
  await expect(bea.getByRole('status')).toHaveText('No owners have listed Nowhere, Wyoming yet.');
  await bea.getByRole('link', { name: 'All cities in Wyoming' }).click();
  await expect(bea.getByRole('heading', { name: 'Owners in Wyoming' })).toBeVisible();
});
