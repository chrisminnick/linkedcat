import { expect, test } from '@playwright/test';
import {
  newOwner,
  profileUrl,
  registeredPage,
  requestConnection,
  signIn,
  signOut,
  openRequests,
} from './support/owners.js';

test('A1: request (no connection while pending), approve, both see it after signing out and in, then disconnect', async ({
  browser,
}) => {
  const kim = newOwner('Kim');
  const lou = newOwner('Lou');
  const kimPage = await registeredPage(browser, kim);
  const louPage = await registeredPage(browser, lou);
  const kimUrl = await profileUrl(kimPage);
  const louUrl = await profileUrl(louPage);

  await requestConnection(kimPage, louUrl);
  await kimPage.getByRole('link', { name: /^Connections/ }).click();
  await expect(kimPage.getByText('You have no connections yet.')).toBeVisible();
  await louPage.getByRole('link', { name: /^Connections/ }).click();
  await expect(louPage.getByText('You have no connections yet.')).toBeVisible();

  await openRequests(louPage, 1);
  await louPage.getByRole('button', { name: `Accept ${kim.name}` }).click();
  await expect(louPage.getByRole('status')).toHaveText(`You are now connected with ${kim.name}.`);

  for (const [page, owner, other] of [
    [kimPage, kim, lou],
    [louPage, lou, kim],
  ] as const) {
    await signOut(page);
    await signIn(page, owner);
    await page.getByRole('link', { name: /^Connections/ }).click();
    await expect(page.getByRole('link', { name: other.name })).toBeVisible();
  }

  await kimPage.getByRole('button', { name: `Disconnect from ${lou.name}` }).click();
  await expect(kimPage.getByRole('status')).toHaveText(
    `You are no longer connected with ${lou.name}.`,
  );
  for (const [page, owner] of [
    [kimPage, kim],
    [louPage, lou],
  ] as const) {
    await signOut(page);
    await signIn(page, owner);
    await page.getByRole('link', { name: /^Connections/ }).click();
    await expect(page.getByText('You have no connections yet.')).toBeVisible();
  }
  await louPage.goto(kimUrl);
  await expect(louPage.getByText(`You are connected with ${kim.name}.`)).toHaveCount(0);
});

test('A6: a denied request leaves neither owner connected, including after signing out and in', async ({
  browser,
}) => {
  const max = newOwner('Max');
  const nia = newOwner('Nia');
  const maxPage = await registeredPage(browser, max);
  const niaPage = await registeredPage(browser, nia);
  const maxUrl = await profileUrl(maxPage);
  const niaUrl = await profileUrl(niaPage);

  await requestConnection(maxPage, niaUrl);
  await niaPage.reload();
  await openRequests(niaPage, 1);
  await niaPage.getByRole('button', { name: `Decline ${max.name}` }).click();
  await expect(niaPage.getByRole('status')).toHaveText(
    `You declined the request from ${max.name}.`,
  );

  for (const [page, owner, otherUrl] of [
    [maxPage, max, niaUrl],
    [niaPage, nia, maxUrl],
  ] as const) {
    await signOut(page);
    await signIn(page, owner);
    await page.getByRole('link', { name: /^Connections/ }).click();
    await expect(page.getByText('You have no connections yet.')).toBeVisible();
    await page.goto(otherUrl);
    await expect(page.getByText('You are connected with')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Request connection' })).toBeVisible();
  }
});
