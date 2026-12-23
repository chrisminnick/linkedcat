import { expect, test } from '@playwright/test';
import { newOwner, profileUrl, registeredPage, requestConnection } from './support/owners.js';

test('A1 (approval step): the recipient approves from the requests page; both see the connection', async ({
  browser,
}) => {
  const ann = newOwner('Ann');
  const bo = newOwner('Bo');
  const annPage = await registeredPage(browser, ann);
  const boPage = await registeredPage(browser, bo);
  const annUrl = await profileUrl(annPage);
  const boUrl = await profileUrl(boPage);

  await requestConnection(annPage, boUrl);
  await boPage.reload();
  await boPage.getByRole('link', { name: 'Requests (1)' }).click();
  await boPage.getByRole('button', { name: `Approve ${ann.name}` }).click();
  await expect(boPage.getByRole('status')).toHaveText(`You are now connected with ${ann.name}.`);
  await expect(boPage.getByText('You have no connection requests waiting.')).toBeVisible();

  await boPage.goto(annUrl);
  await expect(boPage.getByText(`You are connected with ${ann.name}.`)).toBeVisible();
  await annPage.goto(boUrl);
  await expect(annPage.getByText(`You are connected with ${bo.name}.`)).toBeVisible();
});

test('A6 (denial step): the recipient denies from the profile; neither is connected', async ({
  browser,
}) => {
  const cy = newOwner('Cy');
  const di = newOwner('Di');
  const cyPage = await registeredPage(browser, cy);
  const diPage = await registeredPage(browser, di);
  const cyUrl = await profileUrl(cyPage);
  const diUrl = await profileUrl(diPage);

  await requestConnection(cyPage, diUrl);
  await diPage.goto(cyUrl);
  await expect(diPage.getByText(`${cy.name} has asked to connect with you.`)).toBeVisible();
  await diPage.getByRole('button', { name: `Deny ${cy.name}` }).click();
  await expect(diPage.getByRole('status')).toHaveText(`You declined the request from ${cy.name}.`);
  await expect(diPage.getByText(`You are connected with ${cy.name}.`)).toHaveCount(0);

  await cyPage.goto(diUrl);
  await expect(cyPage.getByText(`You are connected with ${di.name}.`)).toHaveCount(0);
  await expect(cyPage.getByRole('button', { name: 'Request connection' })).toBeVisible();
});

test('A15: with requests both ways, approving one revokes the other', async ({ browser }) => {
  const ed = newOwner('Ed');
  const fay = newOwner('Fay');
  const edPage = await registeredPage(browser, ed);
  const fayPage = await registeredPage(browser, fay);
  const edUrl = await profileUrl(edPage);
  const fayUrl = await profileUrl(fayPage);

  // Crossing requests happen when both owners ask before seeing the other's request:
  // Fay opens Ed's profile, Ed then asks Fay, and Fay clicks her still-showing button.
  await fayPage.goto(edUrl);
  await expect(fayPage.getByRole('button', { name: 'Request connection' })).toBeVisible();
  await requestConnection(edPage, fayUrl);
  await fayPage.getByRole('button', { name: 'Request connection' }).click();
  await expect(fayPage.getByRole('status')).toHaveText('Your connection request has been sent.');
  await expect(fayPage.getByText(`Request sent, waiting for ${ed.name} to reply.`)).toBeVisible();

  await fayPage.getByRole('button', { name: `Approve ${ed.name}` }).click();
  await expect(fayPage.getByText(`You are connected with ${ed.name}.`)).toBeVisible();
  await expect(fayPage.getByText('Request sent, waiting')).toHaveCount(0);

  await edPage.goto(fayUrl);
  await expect(edPage.getByText(`You are connected with ${fay.name}.`)).toBeVisible();
  await edPage.getByRole('link', { name: 'Requests', exact: true }).click();
  await expect(edPage.getByText('You have no connection requests waiting.')).toBeVisible();
});
