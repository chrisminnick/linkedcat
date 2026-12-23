import { expect, test } from '@playwright/test';

// Unique per run so the test never collides with earlier sign-ups.
const email = `a7-${Date.now()}@example.com`;

test.describe.configure({ mode: 'serial' });

test('A7: an owner creates an account', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Whiskers9');
  await page.getByLabel('Display name').fill('Tom');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Your account has been created' })).toBeVisible();
  await expect(page.getByText('Welcome to LinkedCat, Tom.')).toBeVisible();
});

test('A7: a duplicate email and a weak password are explained', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(email.toUpperCase());
  await page.getByLabel('Password').fill('whiskers');
  await page.getByLabel('Display name').fill('Tom again');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('Please fix the problems below.');
  await expect(page.getByText('An account with this email already exists.')).toBeVisible();
  await expect(page.getByText('Password must include at least one number.')).toBeVisible();
  await expect(
    page.getByText('Password must include at least one uppercase letter.'),
  ).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveValue('');
});
