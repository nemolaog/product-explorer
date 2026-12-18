import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { sessionSchema, productSchema } from '../src/types';

const identity = () => ({
  email: randomUUID() + '@example.test',
  password: randomUUID(),
});
async function login(
  page: Page,
  credentials: ReturnType<typeof identity>,
  create = false,
) {
  if (create) {
    await page.getByText('Create an account').click();
    await page.getByLabel('Display name').fill('Buyer');
  }
  await page.getByLabel('Email').fill(credentials.email);
  await page.getByLabel(/Password/).fill(credentials.password);
  const response = page.waitForResponse((r) =>
    r.url().endsWith(create ? '/api/register' : '/api/login'),
  );
  await page
    .getByRole('button', { name: create ? 'Register' : 'Sign in', exact: true })
    .click();
  await page.getByText('Sign out').waitFor();
  return {
    Authorization:
      'Bearer ' + sessionSchema.parse(await (await response).json()).token,
  };
}
async function synced(page: Page) {
  await expect(
    page.getByRole('button', { name: /Refresh cart/ }),
  ).toBeEnabled();
}
test('guest cart and favorites survive failed initial sync only for the intended account', async ({
  page,
}) => {
  const user = identity();
  await page.goto('/');
  const card = page.getByRole('article').first();
  await card.getByRole('button', { name: 'Add to favorites' }).click();
  await card.getByRole('button', { name: 'Add to Cart' }).click();
  await page
    .getByRole('link', { name: /Account|Sign in/ })
    .first()
    .click();
  await page.route('**/api/basket', (r) => r.abort());
  await login(page, user, true);
  await expect(page.getByText('Retry sync')).toBeVisible();
  await page.unroute('**/api/basket');
  await page.reload();
  await login(page, identity(), true);
  await synced(page);
  await expect(
    page.getByRole('link', { name: 'Cart', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Favorites', exact: true }),
  ).toBeVisible();
  await page.reload();
  const headers = await login(page, user);
  await synced(page);
  expect(
    await (await page.request.get('/api/basket', { headers })).json(),
  ).toMatchObject({ cart: [{ quantity: 1 }], favorites: [expect.any(Number)] });
});

test('removed products stay removable, checkout survives a lost response and preserves later edits', async ({
  page,
}) => {
  const user = identity();
  await page.goto('/account');
  const headers = await login(page, user, true);
  const admin = sessionSchema.parse(
    await (
      await page.request.post('/api/login', {
        data: {
          email: 'admin@example.test',
          password: process.env.E2E_PASSWORD,
        },
      })
    ).json(),
  );
  const auth = { Authorization: 'Bearer ' + admin.token };
  const p = productSchema.parse(
    await (
      await page.request.post('/api/products', {
        headers: auth,
        data: {
          title: 'Temporary pen',
          price: 6,
          description: 'A pen',
          category: 'Home',
          image: 'https://picsum.photos/id/20/300/300',
          kind: 'Writing',
          attributes: [],
          related: [],
        },
      })
    ).json(),
  );
  const read = async () =>
    (await page.request.get('/api/basket', { headers })).json();
  const put = async (data: unknown) =>
    expect(
      (await page.request.put('/api/basket', { headers, data })).ok(),
    ).toBe(true);
  const valid = { id: 1, quantity: 1 };
  await put({
    version: 0,
    cart: [valid, { id: p.id, quantity: 2 }],
    favorites: [p.id],
  });
  const refresh = async () => {
    await page.getByRole('button', { name: /Refresh cart/ }).click();
    await synced(page);
  };
  await refresh();
  await page.getByRole('link', { name: /Cart/ }).click();
  await expect(page.getByText('Temporary pen')).toBeVisible();
  expect(
    (
      await page.request.delete('/api/products/' + p.id, { headers: auth })
    ).ok(),
  ).toBe(true);
  await refresh();
  await expect(
    page.getByRole('heading', { name: 'Unavailable product #' + p.id }),
  ).toBeVisible();
  await expect(page.getByText(/1 items/)).toContainText('89.99');
  await expect(page.getByText('Place demo order')).toBeDisabled();
  const stale = await read();
  await page.getByRole('button', { name: /Remove unavailable/ }).click();
  await synced(page);
  const staleWrite = await page.request.put('/api/basket', {
    headers,
    data: stale,
  });
  expect(staleWrite.status()).toBe(409);
  await refresh();
  await expect(
    page.getByRole('heading', { name: /Unavailable product/ }),
  ).toHaveCount(0);
  await page.getByRole('link', { name: /Favorites/ }).click();
  await page.getByRole('button', { name: /Remove unavailable/ }).click();
  await synced(page);
  await page.goto('/account');
  await login(page, user);
  await synced(page);
  expect(await read()).toMatchObject({ cart: [valid], favorites: [] });
  await page.getByRole('link', { name: /Cart/ }).click();
  const keys: string[] = [];
  await page.route('**/api/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().postDataJSON().requestId);
    if (keys.length !== 1) return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    const consumed = await read();
    expect(consumed.cart).toEqual([]);
    await put({
      ...consumed,
      cart: [
        { id: 1, quantity: 3 },
        { id: 2, quantity: 1 },
      ],
    });
    await page.route('**/api/basket/snapshot', (r) => r.abort(), { times: 1 });
    await route.abort();
  });
  await page.getByText('Place demo order').click();
  await expect(page.getByText('Cancel order')).toHaveCount(1);
  expect(keys).toEqual([expect.any(String), keys[0]]);
  await page.getByRole('button', { name: 'Retry sync' }).click();
  await synced(page);
  await page.getByRole('link', { name: 'Cart 4' }).click();
  await page.getByText('Place demo order').click();
  await expect(page.getByText('Cancel order')).toHaveCount(2);
  expect(keys[2]).not.toBe(keys[0]);
  const empty = await read();
  await put({ ...empty, cart: [valid, { id: p.id, quantity: 1 }] });
  await refresh();
  await page.getByRole('link', { name: /Cart/ }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByText('Clear Cart').click();
  await synced(page);
  expect((await read()).cart).toEqual([]);
});
test('tabs serialize guest edits and propagate checkout without sharing account data', async ({
  page,
  context,
}) => {
  await context.route(/^https:\/\//, (r) => r.abort());
  const b = await context.newPage();
  await Promise.all([page.goto('/'), b.goto('/')]);
  const card = (tab: Page, i: number) => tab.getByRole('article').nth(i);
  const add = (tab: Page, i: number) =>
    card(tab, i).getByRole('button', { name: 'Add to Cart' }).click();
  const count = (tab: Page, n: number) =>
    expect(
      tab.getByRole('link', { name: n ? 'Cart ' + n : 'Cart', exact: true }),
    ).toBeVisible();
  await Promise.all([add(page, 0), add(b, 1)]);
  await count(page, 2);
  await count(b, 2);
  const user = identity();
  await page.goto('/account');
  await login(page, user, true);
  await synced(page);
  await count(b, 0);
  await count(page, 2);
  await b.goto('/account');
  await login(b, user);
  const guest = await context.newPage();
  await guest.goto('/');
  await add(guest, 2);
  await page.getByRole('link', { name: 'Cart 2' }).click();
  await b.getByRole('link', { name: 'Products', exact: true }).click();
  await Promise.all([
    page
      .getByLabel(/Increase/)
      .first()
      .click(),
    card(b, 1).getByRole('button', { name: 'Add to favorites' }).click(),
  ]);
  await count(b, 3);
  await expect(page.getByRole('link', { name: 'Favorites 1' })).toBeVisible();
  await synced(b);
  await synced(page);
  await b.getByRole('link', { name: 'Account', exact: true }).click();
  await page.getByText('Place demo order').click();
  await count(b, 0);
  await expect(b.getByText('Cancel order')).toBeVisible();
  await b.getByText('Cancel order').click();
  await expect(page.getByText(/· cancelled/)).toBeVisible();
  await count(guest, 1);
  await b.getByText('Sign out').click();
  await count(b, 1);
  await b.goto('/account');
  await login(b, identity(), true);
  await synced(b);
  await count(guest, 0);
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await card(page, 0).getByRole('button', { name: 'Add to favorites' }).click();
  await synced(page);
  await expect(
    b.getByRole('link', { name: 'Favorites', exact: true }),
  ).toBeVisible();
  await count(b, 1);
  await count(page, 0);
});
