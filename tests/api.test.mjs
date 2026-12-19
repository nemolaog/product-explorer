import { vi, test, expect, beforeAll, afterAll } from 'vitest';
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
  expect(await call('health/live')).toEqual({ status: 'ok' });
  expect((await call('health/ready')).storage).toBe('memory');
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
  await call('basket', 'PUT', { version: 0, cart, favorites: [2] }, token);
  expect((await call('basket', 'GET', undefined, user.token)).cart).toEqual(
    cart,
  );
  const requestId = randomUUID();
  await call(
    'orders',
    'POST',
    { cart: [{ ...cart[0], price: 1 }], basketVersion: 1, requestId },
    token,
    400,
  );
  const order = orderSchema.parse(
    await call('orders', 'POST', { cart, requestId, basketVersion: 1 }, token),
  );
  expect(order.totalCents).toBe(17998);
  await call('orders', 'POST', { cart, requestId, basketVersion: 1 }, token);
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
test('atomic basket versions isolate users and reject stale changes', async () => {
  const login = async () =>
    (
      await call('register', 'POST', {
        name: 'Pair',
        email: randomUUID() + '@example.test',
        password,
      })
    ).token;
  const token = await login(),
    other = await login();
  const empty = { version: 0, cart: [], favorites: [] };
  expect(await call('basket', 'GET', undefined, token)).toEqual(empty);
  await call('basket', 'PUT', { cart: [], favorites: [] }, token, 400);
  await call('basket', 'PUT', { ...empty, version: -1 }, token, 400);
  await call('basket', 'PUT', { ...empty, version: 1 }, token, 409);
  for (const version of [0, 1]) {
    const writes = await Promise.all(
      [1, 2].map((id) =>
        fetch(url + 'basket', {
          method: 'PUT',
          headers: {
            authorization: 'Bearer ' + token,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ ...empty, version, favorites: [id] }),
        }),
      ),
    );
    expect(writes.map((r) => r.status).sort()).toEqual([200, 409]);
    const saved = await writes.find((r) => r.ok).json();
    expect(saved.version).toBe(version + 1);
    const snapshot = await call('basket/snapshot', 'GET', undefined, token);
    expect(snapshot.basket).toEqual(saved);
    expect(snapshot.products.map((p) => p.id)).toEqual(saved.favorites);
  }
  await call(
    'orders',
    'POST',
    {
      cart: [{ id: 1, quantity: 1 }],
      basketVersion: 0,
      requestId: randomUUID(),
    },
    token,
    409,
  );
  expect(await call('orders', 'GET', undefined, token)).toEqual([]);
  expect(await call('basket', 'GET', undefined, other)).toEqual(empty);
});
const db = () =>
  app.get(
    createRequire(import.meta.url)('../.server/server/storage.js').Storage,
  );
async function prepared() {
  // Seed independent buyers without consuming the HTTP login suite's rate budget.
  const {Identity}=createRequire(import.meta.url)('../.server/server/auth.js');
  const identity=app.get(Identity);
  const {token,user}=identity.issue(await identity.create({email:randomUUID()+'@example.test',password,name:'Buyer'},'customer'));
  const cart = [{ id: 1, quantity: 1 }];
  const saved = await call(
    'basket',
    'PUT',
    { version: 0, cart, favorites: [2] },
    token,
  );
  const body = { requestId: randomUUID(), cart, basketVersion: saved.version };
  return {
    token,
    email: user.email,
    body,
    saved,
    post: (data = body, status = 201) =>
      call('orders', 'POST', data, token, status),
  };
}
test('concurrent and sequential checkout retries agree, changed intent conflicts', async () => {
  const { post, body, token } = await prepared();
  const [first, second] = await Promise.all([post(), post()]);
  expect(first).toEqual(second);
  expect(await post()).toEqual(first);
  expect(
    (await post({ ...body, cart: [{ id: 1, quantity: 2 }] }, 409)).message,
  ).toMatch(/request/i);
  await post({ ...body, basketVersion: 2 }, 409);
  expect(await call('basket', 'GET', undefined, token)).toEqual({
    cart: [],
    version: 2,
    favorites: [2],
  });
  const other = await prepared();
  expect(await call('orders', 'GET', undefined, other.token)).toEqual([]);
  await call('orders/' + first.id + '/cancel', 'PUT', {}, other.token, 404);
  await other.post({ ...body, cart: [{ id: 2, quantity: 1 }] }, 409);
  expect(await call('orders', 'GET', undefined, other.token)).toEqual([]);
  const b = await other.post(body);
  expect(b.id).toBe(first.id);
  const cancelled = await call(
    'orders/' + first.id + '/cancel',
    'PUT',
    {},
    token,
  );
  expect(cancelled.status).toBe('cancelled');
  expect(b.status).toBe('placed');
  expect(await post()).toEqual(cancelled);
  expect(await other.post(body)).toEqual(b);
  expect(await call('orders', 'GET', undefined, token)).toEqual([cancelled]);
  expect(await call('orders', 'GET', undefined, other.token)).toEqual([b]);
});
test('only one UUID consumes a version and missing versions cannot bypass it', async () => {
  const { post, body, token } = await prepared();
  const responses = await Promise.all(
    [body, { ...body, requestId: randomUUID() }].map((data) =>
      fetch(url + 'orders', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          'content-type': 'application/json',
        },
        body: JSON.stringify(data),
      }),
    ),
  );
  expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await call('orders', 'GET', undefined, token)).toHaveLength(1);
  await post({ ...body, basketVersion: undefined }, 400);
});
test('a basket edit during pricing wins over stale checkout', async () => {
  const { post, body, token, saved, email } = await prepared();
  const store = db();
  const get = store.products.get.bind(store.products);
  const newer = {
    ...saved,
    cart: [
      { id: 1, quantity: 3 },
      { id: 2, quantity: 1 },
    ],
  };
  vi.spyOn(store.products, 'get').mockImplementationOnce(async (key) => {
    await store.baskets.save(email, newer);
    return get(key);
  });
  try {
    await post(body, 409);
    expect(await call('orders', 'GET', undefined, token)).toEqual([]);
    expect((await call('basket', 'GET', undefined, token)).cart).toEqual(
      newer.cart,
    );
  } finally {
    vi.restoreAllMocks();
  }
});
test('interrupted order projection recovers once without clearing subsequent edits', async () => {
  const { post, body, token } = await prepared();
  vi.spyOn(db().orders, 'put').mockRejectedValueOnce(
    new Error('simulated outage'),
  );
  try {
    await post(body, 500);
  } finally {
    vi.restoreAllMocks();
  }
  const current = await call('basket', 'GET', undefined, token);
  expect(current.cart).toEqual([]);
  const after = await call(
    'basket',
    'PUT',
    { ...current, cart: [{ id: 2, quantity: 3 }] },
    token,
  );
  expect((await post()).id).toBe(body.requestId);
  expect(await call('orders', 'GET', undefined, token)).toHaveLength(1);
  expect(await call('basket', 'GET', undefined, token)).toEqual(after);
});
test('projection acknowledgement loss preserves a single order across recovery and cancellation', async () => {
  const { post, body, token } = await prepared();
  const orders = db().orders;
  const put = orders.put.bind(orders);
  vi.spyOn(orders, 'put').mockImplementationOnce(async (...args) => {
    await put(...args);
    throw new Error('simulated acknowledgement loss');
  });
  try {
    await post(body, 500);
  } finally {
    vi.restoreAllMocks();
  }
  const recovered = await post();
  const cancelled = await call(
    'orders/' + recovered.id + '/cancel',
    'PUT',
    {},
    token,
  );
  expect(await post()).toEqual(cancelled);
  expect(await call('orders', 'GET', undefined, token)).toEqual([cancelled]);
  expect((await call('basket', 'GET', undefined, token)).version).toBe(2);
});
test('an unavailable line prevents the full checkout until removed', async () => {
  const { post, body, saved, token } = await prepared();
  const changed = await call(
    'basket',
    'PUT',
    { ...saved, cart: [...saved.cart, { id: 999999, quantity: 1 }] },
    token,
  );
  await post(
    { ...body, cart: changed.cart, basketVersion: changed.version },
    400,
  );
  expect(await call('basket', 'GET', undefined, token)).toEqual(changed);
  const valid = await call(
    'basket',
    'PUT',
    { ...changed, cart: saved.cart },
    token,
  );
  expect(
    (
      await post({
        ...body,
        basketVersion: valid.version,
        requestId: randomUUID(),
      })
    ).totalCents,
  ).toBe(8999);
});
test('retirement after pricing invalidates checkout before it consumes the basket', async () => {
  const { post, body, saved, token } = await prepared();
  const store = db();
  const product = { ...(await store.products.get('1')), id: 77777 };
  await store.products.put(String(product.id), product, true);
  const current = await call(
    'basket',
    'PUT',
    { ...saved, cart: [{ id: product.id, quantity: 1 }] },
    token,
  );
  const original = store.products.get.bind(store.products);
  vi.spyOn(store.products, 'get').mockImplementationOnce(async (key) => {
    const stale = await original(key);
    await store.products.delete(key);
    return stale;
  });
  try {
    await post(
      { ...body, cart: current.cart, basketVersion: current.version },
      409,
    );
  } finally {
    vi.restoreAllMocks();
  }
  expect(await call('orders', 'GET', undefined, token)).toEqual([]);
  expect(await call('basket', 'GET', undefined, token)).toEqual({
    ...current,
    version: current.version + 1,
  });
});
test('merge receipts survive other writes, reject duplicates and expire safely', async () => {
  const { token, saved } = await prepared();
  const merge = { id: randomUUID(), origin: saved.version };
  let current = await call('basket', 'PUT', { ...saved, merge }, token);
  await call('basket', 'PUT', { ...current, merge }, token, 409);
  for (let i = 0; i < 32; i++)
    current = await call(
      'basket',
      'PUT',
      { ...current, merge: { id: randomUUID(), origin: current.version } },
      token,
    );
  const snapshot = await call('basket/snapshot', 'GET', undefined, token);
  expect(snapshot.receipts).toHaveLength(32);
  expect(snapshot.receipts).not.toContain(merge.id);
  await call('basket', 'PUT', { ...current, merge }, token, 409);
});
