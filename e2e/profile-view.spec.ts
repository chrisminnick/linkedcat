import { expect, test, type Browser } from '@playwright/test';
import { openAccountMenu } from './support/owners.js';

const stamp = Date.now();
const viewer = { email: `t08-viewer-${stamp}@example.com`, password: 'Whiskers9', name: 'Vic' };
const subject = { email: `t08-subject-${stamp}@example.com`, password: 'Whiskers9', name: 'Sam' };

async function signedInPage(browser: Browser, owner: typeof viewer) {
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

test("T08.1: an owner views another owner's profile; unknown ids are not found", async ({
  browser,
}) => {
  const sam = await signedInPage(browser, subject);
  await openAccountMenu(sam);
  await sam.getByRole('link', { name: 'Edit profile' }).click();
  await sam.getByLabel('State').selectOption('ME');
  await sam.getByLabel('City').fill('Bangor');
  await sam.getByRole('button', { name: 'Save profile' }).click();
  await sam.getByLabel("Cat's name").fill('Juniper');
  await sam.getByRole('button', { name: 'Add cat' }).click();
  await sam.getByRole('link', { name: 'My profile' }).click();
  const samUrl = sam.url();
  await expect(sam.getByRole('link', { name: 'Edit your profile' })).toBeVisible();

  const vic = await signedInPage(browser, viewer);
  await vic.goto(samUrl);
  await expect(vic.getByRole('heading', { level: 1, name: 'Sam' })).toBeVisible();
  await expect(vic.getByText('Bangor, Maine')).toBeVisible();
  await expect(vic.getByRole('listitem').filter({ hasText: 'Juniper' })).toBeVisible();
  await expect(vic.getByRole('link', { name: 'Edit your profile' })).toHaveCount(0);
  await expect(vic.getByText(subject.email)).toHaveCount(0);

  await vic.goto('/owners/999999999');
  await expect(vic.getByRole('heading', { name: 'Owner not found' })).toBeVisible();
});
