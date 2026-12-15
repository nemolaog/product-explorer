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
const basket = { favorites: [1, 3], cart: [{ id: 1, quantity: 2 }] };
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
  await mongo.close();
  await api('basket', basket, token, 'PUT');
  await api('orders', { cart: basket.cart, requestId: randomUUID() }, token);
  await api('products', sample, admin);
} else {
  assert.deepEqual(await api('basket', undefined, token), basket);
  const orders = await api('orders', undefined, token);
  assert.equal(orders.length, 1);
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
