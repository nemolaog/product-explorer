import { guestItems, guestStorage } from './guest';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import { CartItem, Product, legacyProduct, line } from '../types';
const stored = z.object({
  items: z
    .array(legacyProduct.extend({ quantity: line.shape.quantity }))
    .max(100),
});
export function totals(items: CartItem[]) {
  return {
    items,
    totalItems: items.reduce((n, i) => n + i.quantity, 0),
    totalAmount:
      items.reduce((n, i) => n + Math.round(i.price * 100) * i.quantity, 0) /
      100,
  };
}
interface CartState extends ReturnType<typeof totals> {
  addItem: (p: Product) => void;
  updateQuantity: (id: number, n: number) => void;
  removeItem: (id: number) => void;
  clearCart: () => void;
}
export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      ...totals([]),
      addItem: (p) => {
        const existing = get().items.find((i) => i.id === p.id);
        if (existing) get().updateQuantity(p.id, existing.quantity + 1);
        else if (get().items.length < 100)
          set(totals([...get().items, { ...p, quantity: 1 }]));
      },
      updateQuantity: (id, n) => {
        if (Number.isInteger(n))
          set(
            totals(
              get()
                .items.map((i) =>
                  i.id === id ? { ...i, quantity: Math.min(n, 99) } : i,
                )
                .filter((i) => i.quantity > 0),
            ),
          );
      },
      removeItem: (id) => get().updateQuantity(id, 0),
      clearCart: () => set(totals([])),
    }),
    {
      name: 'product-explorer-cart',
      storage: guestStorage<CartItem>(),
      partialize: guestItems,
      merge: (raw, current) => ({
        ...current,
        ...totals(stored.safeParse(raw).data?.items ?? []),
      }),
    },
  ),
);
