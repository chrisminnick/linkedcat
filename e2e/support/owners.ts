import { expect, type Browser, type Page } from '@playwright/test';

export interface E2eOwner {
  email: string;
  password: string;
  name: string;
}

let counter = 0;
/** A unique owner for this run. */
export function newOwner(label: string): E2eOwner {
  counter += 1;
  const tag = `${Date.now()}-${counter}`;
  return { email: `${label}-${tag}@example.com`, password: 'Whiskers9', name: `${label} ${tag}` };
}

export async function signIn(page: Page, owner: E2eOwner) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your feed' })).toBeVisible();
}

export async function signOut(page: Page) {
  await openAccountMenu(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

/** Opens the menu under the owner's name, which holds Edit profile, Admin and Sign out. */
export async function openAccountMenu(page: Page) {
  await page.locator('.account summary').click();
}

/** Opens the requests tab of the Connections page. */
export async function openRequests(page: Page, waiting = 0) {
  await page.getByRole('link', { name: /^Connections/ }).click();
  const name = waiting ? `Requests (${waiting})` : 'Requests';
  await page.getByRole('link', { name, exact: true }).click();
}

/** Registers the owner in a fresh browser context and returns a signed-in page. */
export async function registeredPage(browser: Browser, owner: E2eOwner): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/register');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByLabel('Display name').fill(owner.name);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Your account has been created' })).toBeVisible();
  await signIn(page, owner);
  return page;
}

export async function profileUrl(page: Page): Promise<string> {
  await page.getByRole('link', { name: 'My profile' }).click();
  return page.url();
}

export async function requestConnection(page: Page, otherProfileUrl: string) {
  await page.goto(otherProfileUrl);
  await page.getByRole('button', { name: 'Request connection' }).click();
  await expect(page.getByRole('status')).toHaveText('Your connection request has been sent.');
}
