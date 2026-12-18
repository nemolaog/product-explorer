import { createJSONStorage } from 'zustand/middleware';
import { basket, type Basket } from '../types';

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
export function guestMerge(email: string, guest: Basket) {
  const key = 'product-explorer-merge:' + email;
  const raw = sessionStorage.getItem(key);
  let prior: Basket | undefined;
  if (raw) {
    try {
      prior = basket.safeParse(JSON.parse(raw)).data;
    } catch {
      sessionStorage.removeItem(key);
    }
  }
  const quantities = new Map(guest.cart.map((i) => [i.id, i.quantity]));
  for (const { id, quantity } of prior?.cart ?? [])
    quantities.set(id, Math.max(quantity, quantities.get(id) ?? 0));
  const contribution: Basket = {
    version: 0,
    cart: Array.from(quantities, ([id, quantity]) => ({ id, quantity })),
    favorites: [...new Set([...guest.favorites, ...(prior?.favorites ?? [])])],
  };
  return {
    contribution,
    save: () => sessionStorage.setItem(key, JSON.stringify(contribution)),
    done: () => sessionStorage.removeItem(key),
  };
}
