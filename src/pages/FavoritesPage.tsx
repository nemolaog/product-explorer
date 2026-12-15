import { Link } from 'react-router-dom';
import { useFavoriteStore } from '../store/favoriteStore';
import { Grid } from '../components/Catalog';
import EmptyState from '../components/EmptyState';
export default function FavoritesPage() {
  return <FavoritesView {...useFavoriteStore()} />;
}
export function FavoritesView({
  items,
  clearFavorites,
}: Pick<
  ReturnType<typeof useFavoriteStore.getState>,
  'items' | 'clearFavorites'
>) {
  return (
    <section className="shell py-10">
      <div className="flex justify-between items-center mb-8">
        <h1>Favorites</h1>
        {items.length > 0 && (
          <button
            onClick={() => {
              if (confirm('Clear all favorites?')) clearFavorites();
            }}
          >
            Clear Favorites
          </button>
        )}
      </div>
      {items.length ? (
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
