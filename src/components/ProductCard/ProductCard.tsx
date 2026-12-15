import { Link } from 'react-router-dom';
import { ProductCardProps } from './ProductCard.types';
import AddToCartButton from '../AddToCartButton/AddToCartButton';
import FavoriteButton from '../FavoriteButton/FavoriteButton';
import ProductImage from '../ProductImage';
export default function ProductCard({ product }: ProductCardProps) {
  return (
    <article className="relative bg-white border rounded-2xl overflow-hidden transition-shadow hover:shadow-lg">
      <FavoriteButton product={product} />
      <Link
        to={'/products/' + product.id}
        className="block focus-visible:outline-offset-[-3px]"
      >
        <ProductImage product={product} className="w-full h-48" />
        <div className="p-5">
          <p className="text-xs text-slate-500 uppercase tracking-wider mb-2">
            {product.category}
          </p>
          <h3 className="font-semibold text-lg line-clamp-2 min-h-[3.5rem]">
            {product.title}
          </h3>
          <p className="text-xl font-bold text-teal-800 mt-2">
            ${product.price.toFixed(2)}
          </p>
        </div>
      </Link>
      <div className="px-5 pb-5">
        <AddToCartButton product={product} className="w-full" />
      </div>
    </article>
  );
}
