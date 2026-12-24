import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { openAccountMenu } from './support/owners.js';
import { e2eDatabaseUrl } from '../tests/helpers/disposable-db.js';

const stamp = Date.now();
const admin = { email: `a9-admin-${stamp}@example.com`, password: 'Admin1234', name: 'Ada' };
const owner = {
  email: `a9-owner-${stamp}@example.com`,
  password: 'Whiskers9',
  name: `Ollie ${stamp}`,
};

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your feed' })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  // The e2e server and this command share the e2e database.
  const out = execFileSync(
    'npx',
    ['tsx', 'scripts/admin-create.ts', '--email', admin.email, '--name', admin.name],
    {
      env: { ...process.env, DATABASE_URL: e2eDatabaseUrl(), ADMIN_PASSWORD: admin.password },
      encoding: 'utf8',
    },
  );
  expect(out).toContain('Created admin');

  const page = await browser.newPage();
  await page.goto('/register');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByLabel('Display name').fill(owner.name);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Your account has been created' })).toBeVisible();
  await page.close();
});

test('A9: a non-admin has no Admin link and is forbidden from admin pages', async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await page.goto('/admin/owners');
  await expect(page.getByRole('heading', { name: 'Forbidden' })).toBeVisible();
  await expect(page.getByText('Only admins can do that.')).toBeVisible();
});

test('A9: the command-line admin promotes an owner, who can then use admin pages', async ({
  page,
}) => {
  await signIn(page, admin.email, admin.password);
  await openAccountMenu(page);
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(page.getByRole('heading', { name: 'Owners' })).toBeVisible();
  await page.getByRole('button', { name: `Make ${owner.name} an admin` }).click();
  await expect(page.getByRole('status')).toHaveText(`${owner.name} is now an admin.`);
  await expect(page.getByRole('button', { name: `Make ${owner.name} an admin` })).toHaveCount(0);

  await openAccountMenu(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, owner.email, owner.password);
  await openAccountMenu(page);
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(page.getByRole('heading', { name: 'Owners' })).toBeVisible();
});
