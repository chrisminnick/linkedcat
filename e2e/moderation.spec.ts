import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { e2eDatabaseUrl } from '../tests/helpers/disposable-db.js';
import { newOwner, registeredPage, signIn } from './support/owners.js';

test('A26: held content is pending for its author, hidden from others, and approved or rejected by an admin', async ({
  browser,
}) => {
  const stamp = Date.now();
  const author = await registeredPage(browser, newOwner('Ora'));
  const listingName = `Crypto giveaway for cats ${stamp}`;
  await author.goto('/listings/new');
  await author.getByLabel('Name').fill(listingName);
  await author.getByLabel('Category').selectOption({ label: 'Health & supplements' });
  await author.getByLabel('Description').fill('Limited time only.');
  await author.getByRole('button', { name: 'Create listing' }).click();
  await expect(author.getByRole('status')).toHaveText(
    'Your listing is waiting for review before others can see it.',
  );

  const updateText = `Payday loan for kibble ${stamp}`;
  await author.goto('/');
  await author.getByLabel('Share an update about your cat').fill(updateText);
  await author.getByRole('button', { name: 'Post update' }).click();
  await expect(author.locator('article.update').filter({ hasText: updateText })).toContainText(
    'Pending review',
  );

  const other = await registeredPage(browser, newOwner('Pip'));
  await other.goto('/listings');
  await expect(other.getByRole('link', { name: listingName })).toHaveCount(0);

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
  await adminPage.goto('/admin/owners');
  await adminPage.getByRole('link', { name: /^Moderation \(\d+\)$/ }).click();
  const held = adminPage.locator('article.held').filter({ hasText: listingName });
  await expect(held).toContainText('Contains a blocked phrase: "crypto giveaway".');
  await held.getByRole('button', { name: `Approve listing ${listingName}` }).click();
  await expect(adminPage.getByRole('status')).toHaveText('Approved. It is now visible.');

  const heldUpdate = adminPage.locator('article.held').filter({ hasText: updateText });
  await heldUpdate.getByRole('button', { name: /^Reject update by / }).click();
  await expect(adminPage.getByRole('status')).toHaveText('Rejected and deleted.');
  await expect(adminPage.locator('article.held').filter({ hasText: updateText })).toHaveCount(0);

  await other.goto('/listings');
  await expect(other.getByRole('link', { name: listingName })).toBeVisible();
  await author.goto('/');
  await expect(author.locator('article.update').filter({ hasText: updateText })).toHaveCount(0);
});
