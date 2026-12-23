import { expect, test } from '@playwright/test';
import { newOwner, registeredPage } from './support/owners.js';

test('A23: an owner creates a listing; missing required fields are each explained', async ({
  browser,
}) => {
  const page = await registeredPage(browser, newOwner('Uma'));
  await page.goto('/listings/new');

  await page.getByRole('button', { name: 'Create listing' }).click();
  await expect(page.getByText('Enter a name for the listing.')).toBeVisible();
  await expect(page.getByText('Choose a category.')).toBeVisible();
  await expect(page.getByText('Enter a description.')).toBeVisible();

  await page.getByLabel('Name').fill('Whisker Wellness Vet');
  await page.getByLabel('Category').selectOption({ label: 'Veterinary care' });
  await page.getByLabel('Description').fill('Cat-only clinic with weekend hours.');
  await page.getByLabel('Web address (optional)').fill('ftp://nope.example');
  await page.getByRole('button', { name: 'Create listing' }).click();
  await expect(
    page.getByText('Enter a web address starting with http:// or https://.'),
  ).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('Whisker Wellness Vet');

  await page.getByLabel('Web address (optional)').fill('https://whisker-wellness.example');
  await page.getByLabel('State').selectOption('CO');
  await page.getByLabel('City').fill('Boulder');
  await page.getByRole('button', { name: 'Create listing' }).click();
  await expect(page.getByRole('status')).toHaveText('Your listing has been created.');
});
