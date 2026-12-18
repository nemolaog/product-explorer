import { expect, test } from '@playwright/test';

test('featured products recover from a late API without navigation', async ({
  page,
}) => {
  let attempts = 0;
  await page.route('**/api/products?limit=4', (route) => {
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 500, body: '' });
    if (attempts === 2) return route.abort();
    return route.continue();
  });
  await page.goto('/');
  await expect(page.getByText('Loading…')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(4);
  expect(attempts).toBe(3);
});

test('a rejected catalog query stays actionable without automatic retries', async ({
  page,
}) => {
  let attempts = 0;
  await page.route('**/api/products?*', (route) => {
    attempts++;
    return route.fulfill({ status: 400, json: { message: 'Invalid filter' } });
  });
  await page.goto('/products?category=Home');
  await expect(page.getByText('Invalid filter')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(attempts).toBe(1);
});
