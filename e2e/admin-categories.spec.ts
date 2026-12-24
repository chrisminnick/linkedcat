import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { e2eDatabaseUrl } from '../tests/helpers/disposable-db.js';
import { newOwner, registeredPage, signIn, openAccountMenu } from './support/owners.js';

test('A22: an admin adds, renames and deletes categories; non-empty ones are kept; owners are forbidden', async ({
  browser,
}) => {
  const admin = newOwner('Admin');
  execFileSync(
    'npx',
    ['tsx', 'scripts/admin-create.ts', '--email', admin.email, '--name', admin.name],
    {
      env: { ...process.env, DATABASE_URL: e2eDatabaseUrl(), ADMIN_PASSWORD: admin.password },
    },
  );
  const page = await (await browser.newContext()).newPage();
  await signIn(page, admin);
  await openAccountMenu(page);
  await page.getByRole('link', { name: 'Admin' }).click();
  await page.getByRole('link', { name: 'Categories' }).click();

  const top = `Events ${Date.now()}`;
  await page.locator('#new-category').fill(top);
  await page.getByRole('button', { name: 'Add category' }).click();
  await expect(page.getByRole('status')).toHaveText(`Added “${top}”.`);

  await page.getByLabel(`New subcategory of ${top}`).fill('Cat shows');
  await page.getByRole('button', { name: `Add subcategory to ${top}` }).click();
  await expect(page.getByRole('status')).toHaveText('Added “Cat shows”.');

  await page.getByRole('button', { name: `Delete ${top}` }).click();
  await expect(page.getByRole('alert')).toHaveText(
    `“${top}” still has subcategories. Delete or move them before deleting it.`,
  );

  await page.getByLabel('New name for Cat shows').fill('Cat shows & fairs');
  await page.getByRole('button', { name: 'Rename Cat shows' }).click();
  await expect(page.getByRole('status')).toHaveText('Renamed to “Cat shows & fairs”.');

  await page.getByRole('button', { name: 'Delete Cat shows & fairs' }).click();
  await expect(page.getByRole('status')).toHaveText('Deleted “Cat shows & fairs”.');
  await page.getByRole('button', { name: `Delete ${top}` }).click();
  await expect(page.getByRole('status')).toHaveText(`Deleted “${top}”.`);

  const owner = await registeredPage(browser, newOwner('Ned'));
  await owner.goto('/admin/categories');
  await expect(owner.getByRole('heading', { name: 'Forbidden' })).toBeVisible();
});
