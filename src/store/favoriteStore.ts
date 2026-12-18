import { guestItems, guestStorage } from './guest';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { z } from 'zod';
import { Product, legacyProduct } from '../types';

interface FavoriteState {
  items: Product[];
  totalItems: number;
  toggleFavorite: (product: Product) => void;
  isFavorite: (productId: number) => boolean;
  removeFavorite: (productId: number) => void;
  clearFavorites: () => void;
}

/**
 * Global favorite store
 * Manages user's favorite products and persists them to localStorage.
 */

export const useFavoriteStore = create<FavoriteState>()(
  persist(
    (set, get) => ({
      items: [],
      totalItems: 0,
      /**
       * Adds a product to favorites if it does not exist,
       * or removes it if it is already favorited.
       */
      toggleFavorite: (product) =>
        set((state) => {
          const exists = state.items.some((item) => item.id === product.id);

          if (!exists && state.items.length >= 500) return state;
          const updatedItems = exists
            ? state.items.filter((item) => item.id !== product.id)
            : [...state.items, product];
          return {
            items: updatedItems,
            totalItems: updatedItems.length,
          };
        }),
      /**
       * Checks whether a product is already in favorites.
       */
      isFavorite: (productId) => {
        return get().items.some((item) => item.id === productId);
      },
      /**
       * Removes a product from favorites by product id.
       */
      removeFavorite: (productId) =>
        set((state) => {
          const updatedItems = state.items.filter(
            (item) => item.id !== productId,
          );

          return {
            items: updatedItems,
            totalItems: updatedItems.length,
          };
        }),
      /**
       * Clears all favorite products.
       */
      clearFavorites: () =>
        set({
          items: [],
          totalItems: 0,
        }),
    }),
    {
      name: 'product-explorer-favorites',
      storage: guestStorage<Product>(),
      partialize: guestItems,
      merge: (raw, current) => {
        const items =
          z.object({ items: z.array(legacyProduct).max(500) }).safeParse(raw)
            .data?.items ?? [];
        return { ...current, items, totalItems: items.length };
      },
    },
  ),
);
