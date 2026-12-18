import { expect, test } from 'vitest';
import { reconcile, sameItems } from '../src/utils/basket';

const line = (id: number, quantity = 1) => ({ id, quantity });
const base = { version: 1, favorites: [1], cart: [line(1)] };

test('replays only local changes and retains independent additions', () => {
  const local = { ...base, favorites: [2], cart: [] };
  const remote = { version: 2, favorites: [1, 3], cart: [line(1), line(4)] };
  expect(reconcile(base, local, remote)).toEqual({
    conflicts: [],
    merged: { version: 2, favorites: [3, 2], cart: [line(4)] },
  });
});

test('does not resurrect removed products or favorites on stale edits', () => {
  const remote = { version: 2, favorites: [], cart: [] };
  const local = { ...base, cart: [line(1, 4), line(2)] };
  expect(reconcile(base, local, remote)).toEqual({
    conflicts: [1],
    merged: { ...remote, cart: [line(2)] },
  });
});

test('identical targets converge and conflicting deletion retains latest quantity', () => {
  const remote = { ...base, version: 2, cart: [line(1, 3)] };
  expect(reconcile(base, remote, remote)).toEqual({
    merged: remote,
    conflicts: [],
  });
  expect(reconcile(base, { ...base, cart: [] }, remote)).toEqual({
    merged: remote,
    conflicts: [1],
  });
  expect(sameItems(base, remote)).toBe(false);
});
