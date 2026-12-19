import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { createClient } from 'redis';
const { ADMIN_EMAIL, ADMIN_PASSWORD, RUN_ID, STEP } = process.env;
assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD && RUN_ID);
const credentials = {
  email: RUN_ID + '@example.test',
  password: createHash('sha256')
    .update(ADMIN_PASSWORD + RUN_ID)
    .digest('hex'),
};
async function api(path, body, token, method = body ? 'POST' : 'GET') {
  const result = await fetch('http://127.0.0.1:3000/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  });
  assert.ok(result.ok, path + ' ' + result.status);
  return result.json();
}
const degraded = STEP === 'degraded';
for (let n = 0; n < 40; n++) {
  const health = await api('health');
  assert.equal(health.storage, 'mongo');
  if (health.cache === (degraded ? 'off' : 'redis')) break;
  assert.ok(n < 39, 'Unexpected cache status ' + health.cache);
  await new Promise((resolve) => setTimeout(resolve, 500));
}
const { token } =
  STEP === 'write'
    ? await api('register', { ...credentials, name: 'Persistence test' })
    : await api('login', credentials);
const admin = (
  await api('login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
).token;
const basket = {
  version: 1,
  favorites: [1, 3],
  cart: [{ id: 1, quantity: 2 }],
};
const title = 'Persistence ' + RUN_ID;
const sample = {
  title,
  price: 10.5,
  category: 'Home',
  kind: 'Notebook',
  description: 'Storage probe',
  image: 'https://picsum.photos/id/20/300/300',
  attributes: [],
  related: [1],
};
if (STEP === 'write') {
  const mongo = new MongoClient(process.env.MONGO_URL);
  await mongo.connect();
  for (const [collection, key] of [
    ['orders', 'value.owner'],
    ['reviews', 'value.productId'],
    ['products', 'value.category'],
  ]) {
    const indexes = await mongo.db().collection(collection).indexes();
    assert.ok(indexes.some((index) => index.key[key] === 1));
  }
  // Exercise migration on this run's isolated account only.
  const collection = mongo.db().collection('baskets');
  const legacy = { cart: basket.cart, favorites: [3] };
  await collection.insertOne({ _id: credentials.email, value: legacy });
  assert.deepEqual(await api('basket', undefined, token), {
    ...legacy,
    version: 0,
  });
  await mongo.close();
  const merge = { id: randomUUID(), origin: 0 };
  const put = (version) =>
    fetch('http://127.0.0.1:3000/api/basket', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({
        ...basket,
        version,
        ...(version === 0 ? { merge } : {}),
      }),
    });
  for (const version of [0, 1]) {
    const responses = await Promise.all([put(version), put(version)]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  }
  assert.deepEqual(await api('basket', undefined, token), {
    ...basket,
    version: 2,
  });
  assert.deepEqual((await api('basket/snapshot', undefined, token)).receipts, [
    merge.id,
  ]);
  console.log('PASS legacy migration, merge receipt and concurrent updates');
  const requestId = randomUUID();
  const checkout = (id, cart = basket.cart) =>
    fetch('http://127.0.0.1:3000/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({ cart, requestId: id, basketVersion: 2 }),
    });
  const ids = [requestId, randomUUID()];
  const attempts = await Promise.all(
    [...ids, ...ids].map((id) => checkout(id)),
  );
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 201, 409, 409]);
  const [first, second] = await Promise.all(
    attempts.filter((r) => r.ok).map((r) => r.json()),
  );
  assert.deepEqual(first, second);
  assert.equal(
    (await checkout(first.id, [{ id: 1, quantity: 1 }])).status,
    409,
  );
  const empty = await api('basket', undefined, token);
  assert.deepEqual(empty, { ...basket, version: 3, cart: [] });
  // Reproduce a crash after committing the basket but before projecting the next order.
  const next = await api(
    'basket',
    { ...empty, cart: basket.cart },
    token,
    'PUT',
  );
  const probe = new MongoClient(process.env.MONGO_URL);
  try {
    await probe.connect();
    console.log(
      'MongoDB',
      (await probe.db().command({ buildInfo: 1 })).version,
    );
    const result = await probe
      .db()
      .collection('baskets')
      .updateOne(
        {
          _id: credentials.email,
          'value.version': next.version,
          pending: { $exists: false },
        },
        {
          $set: {
            value: { ...empty, version: next.version + 1 },
            pending: {
              ...first,
              id: randomUUID(),
              owner: credentials.email,
              basketVersion: next.version,
            },
          },
        },
      );
    assert.equal(result.modifiedCount, 1);
  } finally {
    await probe.close();
  }
  console.log('PASS concurrent checkouts and payload mismatch');
  await api('products', sample, admin);
} else {
  if (STEP === 'read') {
    const probe = new MongoClient(process.env.MONGO_URL);
    try {
      await probe.connect();
      const row = await probe
        .db()
        .collection('baskets')
        .findOne({ _id: credentials.email });
      assert.equal(row.pending, undefined);
      assert.equal(row.receipts.length, 1);
      assert.equal(
        await probe
          .db()
          .collection('orders')
          .countDocuments({ 'value.owner': credentials.email }),
        2,
      );
      console.log('PASS startup recovery before first basket read');
      const original = await probe.db().collection('orders').findOne({
        'value.owner': credentials.email,
        'value.basketVersion': 2,
      });
      const replay = await api(
        'orders',
        {
          requestId: original.value.id,
          basketVersion: 2,
          cart: basket.cart,
        },
        token,
      );
      assert.equal(replay.id, original.value.id);
      assert.equal(replay.created, original.value.created);
      console.log('PASS idempotent retry after restart');
    } finally {
      await probe.close();
    }
  }
  assert.deepEqual(await api('basket', undefined, token), {
    ...basket,
    cart: [],
    version: 5,
  });
  const orders = await api('orders', undefined, token);
  assert.equal(orders.length, 2);
  assert.equal(orders[0].totalCents, 17998);
}
const search = async () => (await api('products?q=' + RUN_ID)).items;
const [product] = await search();
assert.equal(product.title, title);
if (degraded) {
  await api(
    'products/' + product.id,
    { ...sample, price: 12.25 },
    admin,
    'PUT',
  );
  assert.equal((await search())[0].price, 12.25);
} else {
  const redis = createClient({
    url: process.env.REDIS_URL,
    socket: { reconnectStrategy: false },
  });
  await redis.connect();
  const key = 'explorer:catalog:v1';
  assert.ok((await redis.ttl(key)) > 0);
  const cache = JSON.parse(await redis.get(key));
  assert.equal(
    cache.find((p) => p.id === product.id).price,
    STEP === 'restored' ? 12.25 : 10.5,
  );
  if (STEP === 'restored') {
    await api('products/' + product.id, undefined, admin, 'DELETE');
    assert.equal(await redis.exists(key), 0);
    assert.equal((await search()).length, 0);
  }
  redis.destroy();
}
console.log('PASS', STEP);
