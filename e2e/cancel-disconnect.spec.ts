import { expect, test } from '@playwright/test';
import { newOwner, profileUrl, registeredPage, requestConnection } from './support/owners.js';

test('A16: a requester cancels a pending request and can ask again', async ({ browser }) => {
  const gil = newOwner('Gil');
  const hal = newOwner('Hal');
  const gilPage = await registeredPage(browser, gil);
  const halPage = await registeredPage(browser, hal);
  const halUrl = await profileUrl(halPage);

  await requestConnection(gilPage, halUrl);
  await gilPage.getByRole('button', { name: 'Cancel request' }).click();
  await expect(gilPage.getByRole('status')).toHaveText(
    `You cancelled your connection request to ${hal.name}.`,
  );
  await halPage.getByRole('link', { name: 'Requests', exact: true }).click();
  await expect(halPage.getByText('You have no connection requests waiting.')).toBeVisible();

  await requestConnection(gilPage, halUrl);
  await expect(gilPage.getByText(`Request sent, waiting for ${hal.name} to reply.`)).toBeVisible();
});

test('A1 (disconnect step): either owner disconnects; neither remains connected; they can ask again', async ({
  browser,
}) => {
  const ivy = newOwner('Ivy');
  const jo = newOwner('Jo');
  const ivyPage = await registeredPage(browser, ivy);
  const joPage = await registeredPage(browser, jo);
  const ivyUrl = await profileUrl(ivyPage);
  const joUrl = await profileUrl(joPage);

  await requestConnection(ivyPage, joUrl);
  await joPage.goto(ivyUrl);
  await joPage.getByRole('button', { name: `Approve ${ivy.name}` }).click();
  await expect(joPage.getByText(`You are connected with ${ivy.name}.`)).toBeVisible();

  // The recipient (Jo) disconnects.
  await joPage.getByRole('button', { name: 'Disconnect' }).click();
  await expect(joPage.getByRole('status')).toHaveText(
    `You are no longer connected with ${ivy.name}.`,
  );
  await expect(joPage.getByText(`You are connected with ${ivy.name}.`)).toHaveCount(0);
  await ivyPage.goto(joUrl);
  await expect(ivyPage.getByText(`You are connected with ${jo.name}.`)).toHaveCount(0);
  await expect(ivyPage.getByRole('button', { name: 'Request connection' })).toBeVisible();

  // They reconnect, and this time the requester (Ivy) disconnects.
  await requestConnection(ivyPage, joUrl);
  await joPage.goto(ivyUrl);
  await joPage.getByRole('button', { name: `Approve ${ivy.name}` }).click();
  await ivyPage.goto(joUrl);
  await ivyPage.getByRole('button', { name: 'Disconnect' }).click();
  await expect(ivyPage.getByRole('status')).toHaveText(
    `You are no longer connected with ${jo.name}.`,
  );
  await joPage.goto(ivyUrl);
  await expect(joPage.getByText(`You are connected with ${ivy.name}.`)).toHaveCount(0);
});
