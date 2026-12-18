import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

test('retry after a failed save merges a remote cart and focus pulls the next version', async ({
  page,
}) => {
  await page.goto('/account');
  await page.getByText('Create an account').click();
  await page.getByLabel('Display name').fill('Sync test');
  await page.getByLabel('Email').fill(randomUUID() + '@example.test');
  await page.getByLabel(/Password/).fill(randomUUID());
  const registered = page.waitForResponse((r) =>
    r.url().endsWith('/api/register'),
  );
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  const { token } = z
    .object({ token: z.string() })
    .parse(await (await registered).json());
  const headers = { Authorization: 'Bearer ' + token };
  await page.getByText('Sign out').waitFor();
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await page.route('**/api/basket', (route) => route.abort());
  await page.getByRole('button', { name: 'Add to favorites' }).first().click();
  await expect(page.getByText(/Sync interrupted/)).toBeVisible();
  await page.unroute('**/api/basket');
  const save = (version: number, quantity: number, favorites: number[]) =>
    page.request.put('/api/basket', {
      headers,
      data: { version, cart: [{ id: 1, quantity }], favorites },
    });
  expect((await save(0, 2, [])).ok()).toBe(true);
  await page.getByRole('button', { name: 'Retry sync' }).click();
  await expect(page.getByRole('link', { name: 'Cart 2' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Refresh cart/ }),
  ).toBeEnabled();
  const current = await page.request.get('/api/basket', { headers });
  const { favorites } = z
    .object({ version: z.literal(2), favorites: z.array(z.number()).length(1) })
    .parse(await current.json());
  expect((await save(2, 3, favorites)).ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('link', { name: 'Cart 3' })).toBeVisible();
});
