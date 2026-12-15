import { Link } from 'react-router-dom';
import { Product } from '../types';
import ProductCard from './ProductCard/ProductCard';
import EmptyState from './EmptyState';
export function Grid({ items }: { items: Product[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      {items.map((p) => (
        <ProductCard product={p} key={p.id} />
      ))}
    </div>
  );
}
export function Status({
  error,
  retry,
}: {
  error?: Error | null;
  retry?: () => void;
}) {
  return error ? (
    <EmptyState
      title="We couldn't load this page"
      description={error.message}
      action={
        retry ? (
          <button className="primary" onClick={retry}>
            Try again
          </button>
        ) : (
          <Link to="/products">Browse Products</Link>
        )
      }
    />
  ) : (
    <p role="status" className="p-12 text-center">
      Loading…
    </p>
  );
}
