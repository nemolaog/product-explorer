import { chromium, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { writeFileSync } from 'node:fs';

const serial = 'emulator-5580';
const adb = (...args) =>
  execFileSync('adb', ['-s', serial, ...args], { timeout: 15000 });
const shell = (...args) => adb('shell', ...args).toString();
const email = randomBytes(6).toString('hex') + '@example.test';
const password = randomBytes(15).toString('hex');
const title = 'Wireless Noise Cancelling Headphones';
async function locate(label, index = 0) {
  for (let n = 0; n < 5; n++) {
    await wait(350);
    shell('uiautomator', 'dump', '/data/local/tmp/explorer.xml');
    const xml = shell('cat', '/data/local/tmp/explorer.xml');
    const nodes = xml.match(/<node [^>]*>/g) ?? [];
    const node = nodes.filter(
      (item) =>
        item.includes('package="dev.explorer"') &&
        (label === 'input'
          ? item.includes('class="android.widget.EditText"')
          : item.includes('text="' + label + '"')),
    )[index];
    const bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (bounds) {
      const [, x, y, r, b] = bounds.map(Number);
      return [Math.floor((x + r) / 2), Math.floor((y + b) / 2)];
    }
  }
  throw new Error('Android control not found: ' + label);
}
async function tap(label, index = 0) {
  shell('input', 'tap', ...(await locate(label, index)).map(String));
}
const browser = await chromium.launch({
  channel: process.platform === 'win32' ? 'msedge' : undefined,
});
try {
  const page = await browser.newPage({ baseURL: 'http://127.0.0.1:8080' });
  const health = await (await page.request.get('/api/health')).json();
  expect(health).toMatchObject({ storage: 'mongo', cache: 'redis' });
  await page.goto('/account');
  await page.getByText('Create an account').click();
  await page.getByLabel('Display name').fill('Cross platform');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/Password/).fill(password);
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await page.getByText('Sign out').waitFor();
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  const product = page.getByRole('article').filter({ hasText: title });
  async function sync(click) {
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith('/api/basket') &&
        r.request().method() === 'PUT' &&
        r.ok(),
    );
    await click();
    await saved;
  }
  await sync(() =>
    product.getByRole('button', { name: 'Add to favorites' }).click(),
  );
  await sync(() =>
    product.getByRole('button', { name: 'Add to Cart' }).click(),
  );
  console.log('PASS Web registration and basket write');
  adb('reverse', 'tcp:8080', 'tcp:8080');
  shell('am', 'force-stop', 'dev.explorer');
  shell('am', 'start', '-W', '-n', 'dev.explorer/.MainActivity');
  await locate(title);
  await tap('input');
  shell('input', 'text', 'Headphones');
  shell('input', 'keyevent', 'KEYCODE_BACK');
  await tap('Search');
  await locate('Page 1 of 1');
  await tap('View');
  await locate('Noise cancellation: Active');
  await locate('Portable Bluetooth Speaker');
  console.log('PASS Android search, attributes and related products');
  await tap('Sign in');
  await tap('input');
  shell('input', 'text', email);
  await tap('input', 1);
  shell('input', 'text', password);
  shell('input', 'keyevent', 'KEYCODE_BACK');
  await tap('Continue');
  await locate('Subtotal: USD 89.99');
  await locate('Remove');
  console.log('PASS Android login and Web basket restore');
  await tap('+');
  await locate('Subtotal: USD 179.98');
  if (process.env.CAPTURE_DEMO)
    writeFileSync(
      'docs/images/android-basket.png',
      adb('exec-out', 'screencap', '-p'),
    );
  const conflict = () =>
    page.waitForResponse(
      (r) => r.url().endsWith('/api/basket') && r.status() === 409,
    );
  const staleFavorite = conflict();
  await sync(() =>
    product.getByRole('button', { name: 'Remove from favorites' }).click(),
  );
  await staleFavorite;
  await page.getByRole('link', { name: 'Cart 2' }).click();
  await tap('+');
  await locate('Subtotal: USD 269.97');
  await locate('No favorites yet');
  console.log('PASS both clients merged independent stale edits');
  const staleRemoval = conflict();
  await page.getByRole('button', { name: 'Remove' }).click();
  await staleRemoval;
  await expect(page.getByText(/Cart changed on another device/)).toBeVisible();
  await expect(page.getByText(/3 items/)).toContainText('269.97');
  await sync(() => page.getByLabel(/Decrease/).click());
  await tap('+');
  await locate('Subtotal: USD 179.98');
  await locate(
    'Cart changed on another device. Review the latest quantities and try again.',
  );
  console.log(
    'PASS conflicting removal and quantity changes kept current server quantity',
  );
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await sync(() =>
    product.getByRole('button', { name: 'Add to favorites' }).click(),
  );
  await tap('Refresh');
  await tap('Remove');
  await locate('No favorites yet');
  await page.getByRole('button', { name: /Refresh cart/ }).click();
  await expect(
    product.getByRole('button', { name: 'Add to favorites' }),
  ).toBeVisible();
  console.log(
    'PASS Android unfavorite restored on Web without signing in again',
  );
  await page.goto('/account');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/Password/).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByText('Sign out').waitFor();
  await expect(
    page.getByRole('link', { name: 'Favorites', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Cart 2' }).click();
  await expect(page.getByText(/2 items/)).toContainText('179.98');
  console.log('PASS Merged quantity and favorites restored on Web');
  await sync(() => page.getByRole('button', { name: 'Remove' }).click());
  await tap('Refresh');
  await locate('Your cart is empty');
  await tap('Sign out');
  console.log('PASS Web removal reflected on Android');
} finally {
  await browser.close();
}
