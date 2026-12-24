import { expect, test } from '@playwright/test';
import { openAccountMenu } from './support/owners.js';

const owner = { email: `a11-${Date.now()}@example.com`, password: 'Whiskers9', name: 'Ivy' };

test('A11: an owner uploads, replaces and keeps a photo; bad files are explained', async ({
  page,
}) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByLabel('Display name').fill(owner.name);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await openAccountMenu(page);
  await page.getByRole('link', { name: 'Edit profile' }).click();
  await expect(page.getByText('You have not added a photo yet.')).toBeVisible();

  const photo = page.getByRole('img', { name: 'Your profile photo' });

  await page.getByLabel('Photo').setInputFiles('tests/fixtures/photos/cat.jpg');
  await page.getByRole('button', { name: 'Upload photo' }).click();
  await expect(page.getByRole('status')).toHaveText('Your photo has been updated.');
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(64);
  const firstSrc = await photo.getAttribute('src');

  await page.getByLabel('Photo').setInputFiles('tests/fixtures/photos/cat.webp');
  await page.getByRole('button', { name: 'Upload photo' }).click();
  await expect(page.getByRole('status')).toHaveText('Your photo has been updated.');
  const secondSrc = await photo.getAttribute('src');
  expect(secondSrc).toMatch(/\.webp$/);
  expect(secondSrc).not.toBe(firstSrc);

  await page.getByLabel('Photo').setInputFiles('tests/fixtures/photos/not-an-image.png');
  await page.getByRole('button', { name: 'Upload photo' }).click();
  await expect(page.getByText('Photo must be a JPEG, PNG or WebP image.')).toBeVisible();
  await expect(photo).toHaveAttribute('src', secondSrc ?? '');

  await page.getByLabel('Photo').setInputFiles({
    name: 'huge.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 0xff),
  });
  await page.getByRole('button', { name: 'Upload photo' }).click();
  await expect(page.getByText('Photo must be 5 MB or smaller.')).toBeVisible();
  await expect(photo).toHaveAttribute('src', secondSrc ?? '');
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(64);
});
