import { editBasket, useSession, removeUnavailable } from '../api';
import { Link } from 'react-router-dom';
import { useFavoriteStore } from '../store/favoriteStore';
import { Grid } from '../components/Catalog';
import EmptyState from '../components/EmptyState';
export default function FavoritesPage() {
  return (
    <FavoritesView
      items={useFavoriteStore((s) => s.items)}
      clearFavorites={() => editBasket(() => removeUnavailable('favorites'))}
      missing={useSession((s) => s.unavailable.favorites)}
    />
  );
}
export function FavoritesView({
  items,
  clearFavorites,
  missing = [],
}: Pick<
  ReturnType<typeof useFavoriteStore.getState>,
  'items' | 'clearFavorites'
> & { missing?: number[] }) {
  return (
    <section className="shell py-10">
      <div className="flex justify-between items-center mb-8">
        <h1>Favorites</h1>
        {items.length + missing.length > 0 && (
          <button
            onClick={() => {
              if (confirm('Clear all favorites?')) clearFavorites();
            }}
          >
            Clear Favorites
          </button>
        )}
      </div>
      {missing.map((id) => (
        <div
          key={id}
          className="panel flex justify-between gap-3 flex-wrap mb-4"
        >
          <h2>Unavailable product #{id}</h2>
          <button
            className="text-red-700"
            onClick={() => removeUnavailable('favorites', id)}
          >
            Remove unavailable product #{id}
          </button>
        </div>
      ))}
      {items.length || missing.length ? (
        <Grid items={items} />
      ) : (
        <EmptyState
          title="No favorites yet"
          description="Use the heart on a product to save it here."
          action={
            <Link className="primary" to="/products">
              Browse Products
            </Link>
          }
        />
      )}
    </section>
  );
}
