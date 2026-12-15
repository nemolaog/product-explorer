import { test, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { seedProducts } from '../src/data/products';
import { totals } from '../src/store/cartStore';
import { useFavoriteStore } from '../src/store/favoriteStore';
import { filterProducts } from '../src/utils/productFilters';
import { FavoritesView } from '../src/pages/FavoritesPage';
test('money uses cents', () =>
  expect(
    totals([{ ...seedProducts[0], price: 0.1, quantity: 3 }]).totalAmount,
  ).toBe(0.3));
test('description search and sorting', () =>
  expect(
    filterProducts({
      products: seedProducts,
      searchQuery: ' WIRELESS ',
      selectedCategory: 'Electronics',
      sortOption: 'price-low-high',
    }).map((p) => p.id),
  ).toEqual([17, 5, 1]));
test('favorites render empty and populated', () => {
  const render = () =>
    renderToStaticMarkup(
      <MemoryRouter>
        <FavoritesView {...useFavoriteStore.getState()} />
      </MemoryRouter>,
    );
  expect(render()).toContain('No favorites yet');
  useFavoriteStore.setState({ items: [seedProducts[0]], totalItems: 1 });
  expect(render()).toContain('Wireless Noise Cancelling Headphones');
});
