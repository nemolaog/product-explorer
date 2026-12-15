import { test, expect } from '@playwright/test';
test('shop, save, reload, register and place a demo order', async ({
  page,
}) => {
  await page.route('https://picsum.photos/**', (r) => r.abort());
  await page.goto('/products/999');
  await page.getByText('Back to Products', { exact: false }).click();
  await page.getByLabel('Search products').fill('Headphones');
  await expect(page.getByText('1 product · Page 1 of 1')).toBeVisible();
  await page.getByRole('button', { name: 'Add to favorites' }).click();
  await page.getByRole('link', { name: /Favorites/ }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Add to Cart' }).click();
  await page.getByRole('link', { name: /Cart/ }).click();
  await expect(page.getByText('$89.99').first()).toBeVisible();
  await page.getByText('Sign in to checkout').click();
  await page.getByText('Create an account').click();
  await page.getByLabel('Display name').fill('Demo');
  await page.getByLabel('Email').fill(Date.now() + '@example.test');
  await page.getByLabel('Password', { exact: false }).fill(crypto.randomUUID());
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.getByText('Sign out')).toBeVisible();
  await page.getByRole('link', { name: /Cart/ }).click();
  await page.getByText('Place demo order').click();
  await page.getByText('Cancel order').click();
  await expect(page.getByText(/· cancelled/)).toBeVisible();
});

test('mobile browsing, pagination and favorites', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('https://picsum.photos/**', (r) => r.abort());
  await page.goto('/');
  await page.getByText('Browse Products').click();
  await page.getByText('Next', { exact: true }).click();
  await expect(page.getByText(/Page 2 of 3/)).toBeVisible();
  await page
    .getByLabel('Category', { exact: true })
    .selectOption('Electronics');
  await page.getByLabel('Sort By').selectOption('price-low-high');
  await expect(page.getByRole('heading', { level: 3 }).first()).toHaveText(
    'Wireless Charging Pad',
  );
  await page.getByText('Reset Filters').click();
  await page
    .getByRole('heading', { name: 'Wireless Noise Cancelling Headphones' })
    .click();
  await page
    .getByRole('button', { name: 'Add to favorites', exact: true })
    .first()
    .click();
  await expect(page.getByRole('link', { name: 'Favorites 1' })).toBeAttached();
  await expect(page.getByText('Related products')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto('/favorites');
  await page.getByRole('button', { name: 'Remove from favorites' }).click();
  await expect(page.getByText('No favorites yet')).toBeVisible();
});

test('admin manages attributes and related items', async ({ page }) => {
  await page.goto('/account');
  await page.getByLabel('Email').fill('admin@example.test');
  await page
    .getByLabel('Password', { exact: false })
    .fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Admin' }).click();
  await page.getByRole('button', { name: 'Edit' }).nth(3).click();
  await page.getByLabel('Attributes', { exact: false }).fill('Color=Teal');
  await page.getByLabel('Related IDs', { exact: false }).fill('2');
  await page.getByText('Save product').click();
  await expect(page.getByText('Catalog updated')).toBeVisible();
  await page.goto('/products/4');
  await expect(page.getByText('Teal', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3 }).first()).toHaveText(
    'Smart Fitness Watch',
  );
});

test('guest quantity controls and signed-in basket restore', async ({
  page,
}) => {
  const email = Date.now() + '@example.test';
  const password = crypto.randomUUID();
  await page.goto('/products/1');
  await page
    .getByRole('button', { name: 'Add to Cart', exact: true })
    .first()
    .click();
  await page.getByRole('link', { name: /Cart/ }).click();
  await page.getByLabel(/Increase/).click();
  await expect(page.getByText(/2 items/)).toContainText('179.98');
  await page.reload();
  await page.getByLabel(/Decrease/).click();
  await page.getByLabel(/Decrease/).click();
  await expect(page.getByText('Your cart is empty')).toBeVisible();
  await page.goto('/account');
  await page.getByText('Create an account').click();
  await page.getByLabel('Display name').fill('Shopper');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/Password/).fill(password);
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await page.getByText('Sign out').waitFor();
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Cart' }).first().click();
  await page.getByRole('button', { name: 'Add to favorites' }).first().click();
  await page.getByRole('link', { name: 'Account' }).click();
  await page.getByText('Sign out').click();
  await expect(
    page.getByRole('link', { name: 'Cart', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/Password/).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Cart 1' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Favorites 1' })).toBeVisible();
});
