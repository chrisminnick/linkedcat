import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { e2eDatabaseUrl } from '../tests/helpers/disposable-db.js';
import { newOwner, registeredPage, signIn } from './support/owners.js';

async function createListing(page: Page, name: string) {
  await page.goto('/listings/new');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Category').selectOption({ label: 'Nutrition' });
  await page.getByLabel('Description').fill('Is raw food a good idea for an older cat?');
  await page.getByLabel('State').selectOption('WA');
  await page.getByLabel('City').fill('Spokane');
  await page.getByLabel('Web address (optional)').fill('https://raw-question.example/');
  await page.getByRole('button', { name: 'Create listing' }).click();
  await expect(page.getByRole('status')).toHaveText('Your listing has been created.');
}

test('A3 end to end: filter by category and open a result to see the agreed details', async ({
  browser,
}) => {
  const poster = newOwner('Kai');
  const page = await registeredPage(browser, poster);
  const name = `Raw food question ${Date.now()}`;
  await createListing(page, name);

  const reader = await registeredPage(browser, newOwner('Lou'));
  await reader.getByRole('link', { name: 'Listings', exact: true }).click();
  await reader.getByLabel('Category').selectOption({ label: 'Pet questions' });
  await reader.getByRole('button', { name: 'Filter' }).click();
  await reader.getByRole('link', { name }).click();

  await expect(reader.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(reader.getByRole('link', { name: 'Pet questions › Nutrition' })).toBeVisible();
  await expect(reader.getByText('Is raw food a good idea for an older cat?')).toBeVisible();
  await expect(reader.getByText('Spokane, Washington')).toBeVisible();
  await expect(reader.getByRole('link', { name: 'https://raw-question.example/' })).toBeVisible();
  await expect(reader.getByRole('link', { name: 'Edit listing' })).toHaveCount(0);
  await reader.getByRole('link', { name: poster.name }).click();
  await expect(reader.getByRole('heading', { level: 1 })).toHaveText(poster.name);
});

test('A24: the owner edits and deletes their listing; an admin edits another owner’s listing', async ({
  browser,
}) => {
  const page = await registeredPage(browser, newOwner('Max'));
  const name = `Senior cat diet ${Date.now()}`;
  await createListing(page, name);
  await page.getByRole('link', { name }).click();
  const detailsUrl = page.url();

  await page.getByRole('link', { name: 'Edit listing' }).click();
  await page.getByLabel('Name').fill(`${name} (updated)`);
  await page.getByRole('button', { name: 'Save listing' }).click();
  await expect(page.getByRole('status')).toHaveText('Your listing has been saved.');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name} (updated)`);

  const admin = newOwner('Admin');
  execFileSync(
    'npx',
    ['tsx', 'scripts/admin-create.ts', '--email', admin.email, '--name', admin.name],
    {
      env: { ...process.env, DATABASE_URL: e2eDatabaseUrl(), ADMIN_PASSWORD: admin.password },
    },
  );
  const adminPage = await (await browser.newContext()).newPage();
  await signIn(adminPage, admin);
  await adminPage.goto(detailsUrl);
  await adminPage.getByRole('link', { name: 'Edit listing' }).click();
  await adminPage.getByLabel('Description').fill('Edited by an admin for clarity.');
  await adminPage.getByRole('button', { name: 'Save listing' }).click();
  await expect(adminPage.getByText('Edited by an admin for clarity.')).toBeVisible();

  await page.goto(detailsUrl);
  await page.getByRole('button', { name: 'Delete listing' }).click();
  await expect(page.getByRole('status')).toHaveText('Your listing has been deleted.');
  await expect(page.getByRole('link', { name: `${name} (updated)` })).toHaveCount(0);
  await page.goto(detailsUrl);
  await expect(page.getByRole('heading', { name: 'Listing not found' })).toBeVisible();
});
