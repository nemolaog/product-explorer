import { test, expect } from '@playwright/test';
test('storefront and product knowledge presentation', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 960 });
  await page.goto('/');
  await expect(page.getByRole('article')).toHaveCount(4);
  await expect(
    page.getByRole('heading', { name: /Welcome to Product Explorer/i }),
  ).toBeVisible();
  if (process.env.CAPTURE_DEMO)
    await page.screenshot({
      path: 'docs/images/storefront.png',
      fullPage: true,
    });
  for (const width of [320, 375, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await page
        .locator('.tile')
        .evaluateAll(
          (tiles) =>
            tiles.length === 4 &&
            tiles.every((tile) => tile.scrollWidth <= tile.clientWidth),
        ),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText('Wireless Noise Cancelling Headphones').click();
  await expect(
    page.getByText('Noise cancellation', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 3 }).first()).toHaveText(
    'Portable Bluetooth Speaker',
  );
  if (process.env.CAPTURE_DEMO)
    await page.screenshot({ path: 'docs/images/detail.png' });
  await page.goto('/products/abc');
  await expect(
    page.getByRole('heading', { name: 'Product Not Found' }),
  ).toBeVisible();
  await page.goto('/unknown');
  await expect(page.getByText('404 Page Not Found')).toBeVisible();
});
