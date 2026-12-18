import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import main from './.server/server/main.js';

// Run via stdin in the isolated API container. Never bind the second API externally.
assert.equal(process.env.CHECK_PROJECT, 'explorercheck');
assert.equal(process.env.MONGO_URL, 'mongodb://mongo:27017/explorer');
process.env.HOST = '127.0.0.1';
process.env.PORT = '0';
const peer = await main.bootstrap();
try {
  const origins = ['http://127.0.0.1:3000', await peer.getUrl()];
  assert.notEqual(origins[0], origins[1]);
  const sustained = process.env.SUSTAINED === '1';
  const rounds = sustained ? 32 : 8;
  const times = [];
  const statuses = {};
  let token;
  async function send(instance, path, method = 'GET', body) {
    const started = performance.now();
    const response = await fetch(origins[instance] + '/api/' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    times.push(performance.now() - started);
    statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    return { status: response.status, data };
  }
  async function success(instance, path, method, body) {
    const result = await send(instance, path, method, body);
    assert.equal(result.status, method === 'POST' ? 201 : 200, path);
    return result.data;
  }
  for (const instance of [0, 1])
    assert.equal((await success(instance, 'health')).storage, 'mongo');
  token = (
    await success(0, 'register', 'POST', {
      name: 'Concurrency check',
      email: randomUUID() + '@example.test',
      password: randomUUID(),
    })
  ).token;
  const committed = new Set();
  let current = await success(1, 'basket');
  times.length = 0;
  const start = performance.now();
  for (const code of Object.keys(statuses)) delete statuses[code];
  for (let n = 1; n <= rounds; n++) {
    // Spread bursts across rate-limit windows without bypassing the API limiter.
    if (sustained && n > 1) await wait(3200);
    const cart = [{ id: 1, quantity: n }];
    const saved = await success(n % 2, 'basket', 'PUT', {
      ...current,
      cart,
      favorites: [3],
    });
    const order = (requestId) => ({
      requestId,
      basketVersion: saved.version,
      cart,
    });
    const intents = [order(randomUUID()), order(randomUUID())];
    const attempts = await Promise.all(
      intents.flatMap((body) =>
        [0, 1].map((i) => send(i, 'orders', 'POST', body)),
      ),
    );
    const groups = [attempts.slice(0, 2), attempts.slice(2)];
    const winner = groups.findIndex((pair) =>
      pair.every((r) => r.status === 201),
    );
    assert.notEqual(winner, -1);
    assert.deepEqual(
      groups[1 - winner].map((r) => r.status),
      [409, 409],
    );
    const [first, second] = groups[winner];
    assert.deepEqual(first.data, second.data);
    assert.equal(first.data.id, intents[winner].requestId);
    committed.add(first.data.id);
    const consumed = await success(1, 'basket');
    assert.deepEqual(consumed, {
      ...saved,
      version: saved.version + 1,
      cart: [],
    });

    const next = await success(0, 'basket', 'PUT', { ...consumed, cart });
    const edit = {
      ...next,
      cart: [
        { id: 1, quantity: n + 1 },
        { id: 2, quantity: 1 },
      ],
    };
    const intent = { ...order(randomUUID()), basketVersion: next.version };
    const [checkout, update] = await Promise.all([
      send(n % 2, 'orders', 'POST', intent),
      send(1 - (n % 2), 'basket', 'PUT', edit),
    ]);
    if (checkout.status === 201) {
      assert.equal(update.status, 409);
      committed.add(intent.requestId);
    } else {
      assert.equal(checkout.status, 409);
      assert.equal(update.status, 200);
    }
    assert.deepEqual(
      await success(1, 'orders', 'POST', intents[winner]),
      first.data,
    );
    current = await success(0, 'basket');
    assert.deepEqual(current, {
      ...next,
      version: next.version + 1,
      cart: update.status === 200 ? edit.cart : [],
    });
    assert.deepEqual(await success(1, 'basket'), current);
    const orders = await success(1, 'orders');
    assert.equal(orders.length, committed.size);
    assert.deepEqual(new Set(orders.map((o) => o.id)), committed);
  }
  times.sort((a, b) => a - b);
  const percentile = (p) =>
    Number(times[Math.ceil(times.length * p) - 1].toFixed(1));
  console.log(
    'PASS two API processes',
    JSON.stringify({
      rounds,
      seconds: Number(((performance.now() - start) / 1000).toFixed(1)),
      requests: times.length,
      statuses,
      p50ms: percentile(0.5),
      p95ms: percentile(0.95),
      p99ms: percentile(0.99),
    }),
  );
} finally {
  await peer.close();
}
