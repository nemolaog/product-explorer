import { test, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import {
  catalogSchema,
  detailSchema,
  orderSchema,
  sessionSchema,
} from '../src/types';
let app, url;
const password = randomUUID(),
  email = 'owner@example.test',
  credentials = { email, password };
beforeAll(async () => {
  delete process.env.MONGO_URL;
  delete process.env.REDIS_URL;
  Object.assign(process.env, {
    HOST: '127.0.0.1',
    PORT: '0',
    ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: password,
    JWT_SECRET: randomUUID(),
  });
  app = await createRequire(import.meta.url)(
    '../.server/server/main.js',
  ).bootstrap();
  url = (await app.getUrl()) + '/api/';
}, 20000);
afterAll(async () => await app?.close());
async function call(
  path,
  method = 'GET',
  body,
  token,
  status = method === 'POST' ? 201 : 200,
) {
  const r = await fetch(url + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  expect(r.status, JSON.stringify(data.message)).toBe(status);
  return data;
}
test('catalog filters, pagination, detail and API contracts', async () => {
  expect((await call('health')).storage).toBe('memory');
  expect((await call('docs-json')).paths['/api/products']).toBeDefined();
  expect(
    (await call('docs-json')).paths['/api/register'].post.requestBody.content[
      'application/json'
    ].schema.required,
  ).toContain('password');
  const page = catalogSchema.parse(
    await call('products?q=wireless&sort=price-low-high&limit=2'),
  );
  expect(page.items.map((p) => p.id)).toEqual([17, 5]);
  expect(page.pages).toBe(2);
  expect(
    detailSchema.parse(await call('products/1')).recommendations[0].id,
  ).toBe(3);
  await call('products/999', 'GET', undefined, undefined, 404);
  await call('products?page=0', 'GET', undefined, undefined, 400);
  expect(
    (
      await call('graphql', 'POST', {
        query: '{ products(category:"Home"){total} }',
      })
    ).data.products.total,
  ).toBe(5);
});
test('authentication, role checks, reviews, basket, price authority and isolated orders', async () => {
  await call(
    'register',
    'POST',
    { ...credentials, name: 'Alice', role: 'admin' },
    undefined,
    400,
  );
  const user = sessionSchema.parse(
    await call('register', 'POST', { ...credentials, name: 'Alice' }),
  );
  await call(
    'login',
    'POST',
    { ...credentials, password: randomUUID() },
    undefined,
    401,
  );
  const { token } = sessionSchema.parse(
    await call('login', 'POST', credentials),
  );
  await call('me', 'GET', undefined, 'invalid', 401);
  await call('admin/summary', 'GET', undefined, token, 403);
  expect((await call('me', 'PUT', { name: 'Alex' }, token)).name).toBe('Alex');
  await call('products', 'POST', {}, token, 403);
  const review = await call(
    'products/1/review',
    'PUT',
    { text: 'Great fit', stars: 4 },
    token,
  );
  expect(review.reviews).toEqual([
    { text: 'Great fit', stars: 4, name: 'Alex' },
  ]);
  const cart = [{ id: 1, quantity: 2 }];
  await call('basket', 'PUT', { cart, favorites: [2] }, token);
  expect((await call('basket', 'GET', undefined, user.token)).cart).toEqual(
    cart,
  );
  const requestId = randomUUID();
  await call(
    'orders',
    'POST',
    { cart: [{ ...cart[0], price: 1 }], requestId },
    token,
    400,
  );
  const order = orderSchema.parse(
    await call('orders', 'POST', { cart, requestId }, token),
  );
  expect(order.totalCents).toBe(17998);
  await call('orders', 'POST', { cart, requestId }, token);
  expect(await call('orders', 'GET', undefined, token)).toHaveLength(1);
  const admin = (
    await call('login', 'POST', { email: 'admin@example.test', password })
  ).token;
  await call('orders/' + order.id + '/cancel', 'PUT', {}, admin, 404);
  expect(
    (await call('orders/' + order.id + '/cancel', 'PUT', {}, token)).status,
  ).toBe('cancelled');
  const input = {
    title: 'Test pen',
    price: 3.99,
    description: 'A pen',
    category: 'Home',
    image: 'https://picsum.photos/id/20/300/300',
    kind: 'Writing',
    attributes: [],
    related: [1],
  };
  const p = await call('products', 'POST', input, admin);
  expect(
    (
      await call(
        'products/' + p.id,
        'PUT',
        { ...input, title: 'Updated pen' },
        admin,
      )
    ).title,
  ).toBe('Updated pen');
  await call('products/' + p.id, 'DELETE', undefined, admin);
  await call('products/' + p.id, 'GET', undefined, undefined, 404);
});
