import { expect, test, type Browser } from '@playwright/test';

const stamp = Date.now();
const requester = {
  email: `a1p-req-${stamp}@example.com`,
  password: 'Whiskers9',
  name: `Rae ${stamp}`,
};
const recipient = {
  email: `a1p-rec-${stamp}@example.com`,
  password: 'Whiskers9',
  name: `Cal ${stamp}`,
};

async function signedInPage(browser: Browser, owner: typeof requester) {
  const page = await browser.newPage();
  await page.goto('/register');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByLabel('Display name').fill(owner.name);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your feed' })).toBeVisible();
  return page;
}

test('A1 (pending step): a sent request is pending for both owners and is not a connection', async ({
  browser,
}) => {
  const cal = await signedInPage(browser, recipient);
  const rae = await signedInPage(browser, requester);
  await rae.getByRole('link', { name: 'My profile' }).click();
  const raeUrl = rae.url();
  await expect(rae.getByRole('button', { name: 'Request connection' })).toHaveCount(0);

  await rae.getByRole('link', { name: 'Find owners' }).click();
  await rae.getByLabel('Search by owner name, cat name, city or state').fill(recipient.name);
  await rae.getByRole('button', { name: 'Search' }).click();
  await rae.getByRole('link', { name: recipient.name }).click();
  await rae.getByRole('button', { name: 'Request connection' }).click();
  await expect(rae.getByRole('status')).toHaveText('Your connection request has been sent.');
  await expect(
    rae.getByText(`Request sent, waiting for ${recipient.name} to reply.`),
  ).toBeVisible();
  await expect(rae.getByRole('button', { name: 'Request connection' })).toHaveCount(0);
  await expect(rae.getByText(`You are connected with ${recipient.name}.`)).toHaveCount(0);

  await cal.goto(raeUrl);
  await expect(cal.getByText(`${requester.name} has asked to connect with you.`)).toBeVisible();
  await expect(cal.getByText(`You are connected with ${requester.name}.`)).toHaveCount(0);
});
