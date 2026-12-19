import { createJSONStorage } from 'zustand/middleware';
import { basket, mergeOperation, receiptLimit, type Basket } from '../types';

let signedIn = false;
export function setSignedIn(value: boolean) {
  signedIn = value;
}
// Signed-in tabs must never replace another tab's guest state.
export function guestStorage<T>() {
  return createJSONStorage<{ items: T[] }>(() => {
    const storage = window.localStorage;
    return {
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        if (!signedIn) storage.setItem(key, value);
      },
      removeItem: (key) => storage.removeItem(key),
    };
  });
}
export function guestItems<T>({ items }: { items: T[] }) {
  return { items: signedIn ? [] : items };
}

// Keep only the guest contribution, scoped to this tab and authenticated account.
const pending = basket.extend({ merge: mergeOperation });
export function guestMerge(email: string, guest: Basket, receipts: string[]) {
  const key = 'product-explorer-merge:' + email;
  const raw = sessionStorage.getItem(key);
  let prior;
  let expired = false;
  if (raw) {
    try {
      const parsed = pending.safeParse(JSON.parse(raw));
      if (parsed.success) {
        const record = parsed.data;
        if (!receipts.includes(record.merge.id)) {
          const age = guest.version - record.merge.origin;
          if (age >= 0 && age < receiptLimit) prior = record;
          else expired = true;
        }
      } else expired = true;
    } catch {
      expired = true;
    }
  }
  const quantities = new Map(guest.cart.map((i) => [i.id, i.quantity]));
  for (const { id, quantity } of prior?.cart ?? [])
    quantities.set(id, Math.max(quantity, quantities.get(id) ?? 0));
  const merge = prior?.merge ?? {
    id: crypto.randomUUID(),
    origin: guest.version,
  };
  const contribution = {
    version: guest.version,
    cart: Array.from(quantities, ([id, quantity]) => ({ id, quantity })),
    favorites: [...new Set([...guest.favorites, ...(prior?.favorites ?? [])])],
    merge,
  };
  return {
    contribution,
    expired,
    save: () => sessionStorage.setItem(key, JSON.stringify(contribution)),
    done: () => sessionStorage.removeItem(key),
  };
}
