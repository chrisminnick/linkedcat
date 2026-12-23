import { expect, test } from '@playwright/test';
import { newOwner, profileUrl, registeredPage, requestConnection } from './support/owners.js';

test('A2: after approval, an owner posts; the connected owner refreshes and sees the same update', async ({
  browser,
}) => {
  const sal = newOwner('Sal');
  const ty = newOwner('Ty');
  const salPage = await registeredPage(browser, sal);
  const tyPage = await registeredPage(browser, ty);
  const salUrl = await profileUrl(salPage);
  const tyUrl = await profileUrl(tyPage);

  await requestConnection(salPage, tyUrl);
  await tyPage.goto(salUrl);
  await tyPage.getByRole('button', { name: `Approve ${sal.name}` }).click();
  await expect(tyPage.getByText(`You are connected with ${sal.name}.`)).toBeVisible();

  const text = `Biscuit stole a sock ${Date.now()}`;
  await salPage.goto('/');
  await salPage.getByLabel('Share an update about your cat').fill(text);
  await salPage.getByRole('button', { name: 'Post update' }).click();
  await expect(salPage.getByRole('status')).toHaveText('Your update has been posted.');

  await tyPage.goto('/');
  await tyPage.reload();
  const update = tyPage.locator('article.update').filter({ hasText: text });
  await expect(update).toHaveCount(1);
  await expect(update.getByRole('link', { name: sal.name })).toBeVisible();
  await expect(update.getByRole('link', { name: 'Edit this update' })).toHaveCount(0);

  // After disconnecting, the update leaves Ty's feed.
  await tyPage.goto(salUrl);
  await tyPage.getByRole('button', { name: 'Disconnect' }).click();
  await tyPage.goto('/');
  await expect(tyPage.locator('article.update').filter({ hasText: text })).toHaveCount(0);
});
