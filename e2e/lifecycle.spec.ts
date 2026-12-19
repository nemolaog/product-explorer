import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { sessionSchema, basket } from '../src/types';

const buyer = () => ({
  email: randomUUID() + '@example.test',
  password: randomUUID(),
});
async function submit(
  page: Page,
  user: ReturnType<typeof buyer>,
  create = false,
) {
  if (create) {
    await page.getByText('Create an account').click();
    await page.getByLabel('Display name').fill('Buyer');
  }
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel(/Password/).fill(user.password);
  await page
    .getByRole('button', { name: create ? 'Register' : 'Sign in', exact: true })
    .click();
}
async function headers(page: Page, user: ReturnType<typeof buyer>) {
  const response = await page.request.post('/api/register', {
    data: { ...user, name: 'Buyer' },
  });
  return {
    Authorization: 'Bearer ' + sessionSchema.parse(await response.json()).token,
  };
}
test('delayed A snapshot cannot revive a session after B signs out', async ({
  page,
}) => {
  const a = buyer(),
    b = buyer();
  const auth = await headers(page, a);
  await headers(page, b);
  await page.request.put('/api/basket', {
    headers: auth,
    data: { version: 0, cart: [{ id: 1, quantity: 2 }], favorites: [1] },
  });
  await page.goto('/account');
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let ready = () => {};
  const held = new Promise<void>((resolve) => {
    ready = resolve;
  });
  await page.route(
    '**/api/basket/snapshot',
    async (route) => {
      const snapshot = await route.fetch();
      ready();
      await gate;
      await route.fulfill({ response: snapshot });
    },
    { times: 1 },
  );
  await submit(page, a);
  await held;
  await page.getByText('Create an account').click();
  await page.getByText('Already registered? Sign in').click();
  await submit(page, b);
  await expect(page.getByText(b.email, { exact: false })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Cart', exact: true }),
  ).toBeVisible();
  await page.getByText('Sign out').click();
  const form = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(form).toBeVisible();
  const finished = page.waitForResponse((r) =>
    r.url().endsWith('/basket/snapshot'),
  );
  release();
  await (await finished).finished();
  await page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(r));
    await navigator.locks.request('product-explorer-guest', () => {});
  });
  await expect(form).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Cart', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Favorites', exact: true }),
  ).toBeVisible();
});
for (const mode of ['checkout', 'delete', 'undelivered']) {
  test('guest merge recovery after ' + mode, async ({ page }) => {
    const user = buyer(),
      auth = await headers(page, user);
    const read = async () =>
      basket.parse(
        await (await page.request.get('/api/basket', { headers: auth })).json(),
      );
    await page.goto('/');
    const card = page.getByRole('article').first();
    await card.getByRole('button', { name: 'Add to Cart' }).click();
    await card.getByRole('button', { name: 'Add to favorites' }).click();
    await page.getByRole('link', { name: 'Sign in' }).click();
    await page.route('**/api/basket', async (r) => {
      if (mode !== 'undelivered') expect((await r.fetch()).ok()).toBe(true);
      await r.abort();
    });
    await submit(page, user);
    await expect(page.getByText('Retry sync')).toBeVisible();
    const current = await read();
    expect(current.version).toBe(mode === 'undelivered' ? 0 : 1);
    if (mode === 'checkout') {
      expect(
        (
          await page.request.post('/api/orders', {
            headers: auth,
            data: {
              cart: current.cart,
              requestId: randomUUID(),
              basketVersion: 1,
            },
          })
        ).ok(),
      ).toBe(true);
    }
    if (mode !== 'checkout') {
      expect(
        (
          await page.request.put('/api/basket', {
            headers: auth,
            data: {
              version: current.version,
              cart: [],
              favorites: mode === 'delete' ? [] : [3],
            },
          })
        ).ok(),
      ).toBe(true);
    }
    const before = await read();
    await page.unroute('**/api/basket');
    for (let i = 0; i < (mode === 'undelivered' ? 1 : 2); i++) {
      await page.reload();
      await submit(page, user);
      await expect(
        page.getByRole('button', { name: /Refresh cart/ }),
      ).toBeEnabled();
      if (mode === 'undelivered')
        expect(await read()).toEqual({
          version: 2,
          cart: [{ id: 1, quantity: 1 }],
          favorites: [3, 1],
        });
      else expect(await read()).toEqual(before);
    }
  });
}
