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
  const client = new MongoClient(MONGO_URL);
  await client.connect();
  const baskets = client.db().collection('baskets');
  const orders = client.db().collection('orders');
  if (PHASE === 'restored') {
    assert.equal(
      await baskets.countDocuments({ pending: { $exists: true } }),
      3,
    );
    assert.equal(await orders.countDocuments(), 3);
  }
  const app = await main.bootstrap();
  try {
    const base = (await app.getUrl()) + '/api/';
    if (PHASE === 'restored') {
      assert.equal(
        await baskets.countDocuments({ pending: { $exists: true } }),
        0,
      );
      assert.equal(await orders.countDocuments(), 4);
    }
    for (const scenario of ['missing', 'inserted', 'cancelled', 'new-cart']) {
      const credentials = {
        email: scenario + '-' + RUN_ID + '@example.test',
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
        cart: scenario === 'new-cart' ? [{ id: 2, quantity: 3 }] : [],
        favorites: [1, 3],
        version: scenario === 'new-cart' ? 3 : 2,
      };
      const owner = credentials.email;
      if (PHASE === 'source') {
        token = (
          await api('register', { ...credentials, name: 'Restore check' })
        ).token;
        const merge = { id: randomUUID(), origin: 0 };
        await api(
          'basket',
          { version: 0, cart, favorites: [1, 3], merge },
          'PUT',
        );
        const placed = await api('orders', {
          cart,
          requestId: randomUUID(),
          basketVersion: 1,
        });
        if (scenario === 'new-cart') {
          await api('basket', { ...final, version: 2 }, 'PUT');
        } else {
          const row = await orders.findOne({ 'value.owner': owner });
          assert.equal(row.value.id, placed.id);
          if (scenario === 'cancelled')
            await api('orders/' + placed.id + '/cancel', {}, 'PUT');
          // Simulate the two interruptions only inside this disposable synthetic database.
          if (scenario === 'missing')
            assert.equal(
              (await orders.deleteOne({ _id: row._id, 'value.owner': owner }))
                .deletedCount,
              1,
            );
          const result = await baskets.updateOne(
            { _id: owner, 'value.version': 2 },
            { $set: { pending: row.value } },
          );
          assert.equal(result.modifiedCount, 1);
        }
      } else {
        token = (await api('login', credentials)).token;
        const list = await api('orders');
        assert.equal(list.length, 1);
        assert.equal(
          list[0].status,
          scenario === 'cancelled' ? 'cancelled' : 'placed',
        );
        assert.equal(list[0].totalCents, 17998);
        for (let retry = 0; retry < 2; retry++)
          assert.deepEqual(
            await api('orders', {
              cart,
              basketVersion: 1,
              requestId: list[0].id,
            }),
            list[0],
          );
        assert.deepEqual(await api('orders'), list);
        assert.deepEqual(await api('basket'), final);
        const snapshot = await api('basket/snapshot');
        assert.equal(snapshot.receipts.length, 1);
        assert.equal(snapshot.products.length, scenario === 'new-cart' ? 3 : 2);
        assert.equal(
          (await api('basket', final, 'PUT')).version,
          final.version + 1,
        );
        console.log('PASS cold restore', scenario);
      }
    }
  } finally {
    await client.close();
    await app.close();
  }
}
