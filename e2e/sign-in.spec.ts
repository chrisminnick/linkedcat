import { expect, test, type Page } from '@playwright/test';
import { openAccountMenu } from './support/owners.js';

const owner = { email: `a8-${Date.now()}@example.com`, password: 'Whiskers9', name: 'Mia' };

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/register');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByLabel('Display name').fill(owner.name);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Your account has been created' })).toBeVisible();
  await page.close();
});

test('A8: a signed-out visitor is sent to sign-in, then returned after signing in', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in\?next=%2F$/);
  await signIn(page, owner.email, owner.password);
  await expect(page).toHaveURL(/\/$/);
  await openAccountMenu(page);
  await expect(page.getByText(`Signed in as ${owner.name}`)).toBeVisible();
});

test('A8: wrong password and unknown email get the same generic error', async ({ page }) => {
  for (const [email, password] of [
    [owner.email, 'Wrong1234'],
    ['nobody@example.com', owner.password],
  ] as const) {
    await page.goto('/sign-in');
    await signIn(page, email, password);
    await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.');
    await expect(page.getByLabel('Password')).toHaveValue('');
  }
});

test('A8: signing out ends the session', async ({ page }) => {
  await page.goto('/sign-in');
  await signIn(page, owner.email, owner.password);
  await openAccountMenu(page);
  await expect(page.getByText(`Signed in as ${owner.name}`)).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in\?next=%2F$/);
});

test('A8: the registration page links to sign-in', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
