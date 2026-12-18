import type { Basket } from '../types';

export function sameItems(a: Basket, b: Basket) {
  return (
    a.cart.length === b.cart.length &&
    a.favorites.length === b.favorites.length &&
    a.cart.every((line) =>
      b.cart.some(
        (other) => other.id === line.id && other.quantity === line.quantity,
      ),
    ) &&
    a.favorites.every((id) => b.favorites.includes(id))
  );
}

// Replay only local edits. An absent line represents removal, never quantity zero.
export function reconcile(base: Basket, local: Basket, remote: Basket) {
  const quantities = (b: Basket) =>
    new Map(b.cart.map(({ id, quantity }) => [id, quantity]));
  const before = quantities(base),
    wanted = quantities(local),
    current = quantities(remote);
  const conflicts: number[] = [];
  for (const id of new Set([...before.keys(), ...wanted.keys()])) {
    const old = before.get(id),
      next = wanted.get(id),
      latest = current.get(id);
    if (old === next || latest === next) continue;
    if (latest !== old) {
      conflicts.push(id);
      continue;
    }
    if (next === undefined) current.delete(id);
    else current.set(id, next);
  }
  const favorites = new Set(remote.favorites);
  for (const id of base.favorites)
    if (!local.favorites.includes(id)) favorites.delete(id);
  for (const id of local.favorites)
    if (!base.favorites.includes(id)) favorites.add(id);
  const merged: Basket = {
    version: remote.version,
    cart: Array.from(current, ([id, quantity]) => ({ id, quantity })),
    favorites: [...favorites],
  };
  return { merged, conflicts };
}
