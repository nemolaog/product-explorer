import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import main from './.server/server/main.js';
const { MONGO_URL, RUN_ID, PHASE } = process.env;
assert.match(RUN_ID, /^[a-f0-9]{20}$/);
assert.ok(['source', 'restored', 'digest'].includes(PHASE));
assert.ok(
  ['source', 'restored'].some(
    (side) =>
      MONGO_URL === 'mongodb://pe-' + RUN_ID + '-' + side + ':27017/drill',
  ),
);
if (PHASE === 'digest') {
  const client = new MongoClient(MONGO_URL);
  try {
    const db = client.db();
    const names = (await db.listCollections().toArray())
      .map((c) => c.name)
      .sort();
    assert.ok(
      names.includes('orders') &&
        names.includes('baskets') &&
        names.includes('users'),
    );
    for (const name of names) {
      const collection = db.collection(name);
      const docs = await collection.find().sort({ _id: 1 }).toArray();
      const indexes = (await collection.indexes()).sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      const hash = createHash('sha256')
        .update(JSON.stringify([docs, indexes]))
        .digest('hex');
      console.log('digest', name, docs.length, hash);
    }
  } finally {
    await client.close();
  }
} else {
  const app = await main.bootstrap();
  try {
    const base = (await app.getUrl()) + '/api/';
    const credentials = {
      email: RUN_ID + '@example.test',
      password: createHash('sha256').update(RUN_ID).digest('hex'),
    };
    let token;
    async function api(path, body, method = body ? 'POST' : 'GET') {
      const result = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify(body),
      });
      assert.ok(result.ok, path + ' ' + result.status);
      return result.json();
    }
    const cart = [{ id: 1, quantity: 2 }];
    const final = {
      cart: [{ id: 2, quantity: 3 }],
      favorites: [1, 3],
      version: 3,
    };
    if (PHASE === 'source') {
      token = (await api('register', { ...credentials, name: 'Restore check' }))
        .token;
      await api('basket', { version: 0, cart, favorites: [1, 3] }, 'PUT');
      await api('orders', { cart, requestId: randomUUID(), basketVersion: 1 });
      await api('basket', { ...final, version: 2 }, 'PUT');
    } else {
      token = (await api('login', credentials)).token;
      const orders = await api('orders');
      assert.equal(orders.length, 1);
      assert.equal(orders[0].totalCents, 17998);
      assert.deepEqual(
        await api('orders', {
          cart,
          basketVersion: 1,
          requestId: orders[0].id,
        }),
        orders[0],
      );
      assert.deepEqual(await api('basket'), final);
      assert.equal((await api('basket/snapshot')).products.length, 3);
      assert.equal((await api('basket', final, 'PUT')).version, 4);
      console.log(
        'PASS cold restore: login, replay, basket, favorites, products and new write',
      );
    }
  } finally {
    await app.close();
  }
}
