import {ProductCardProps} from './ProductCard.types';
import {Link} from "react-router-dom";
import AddToCartButton from "../AddToCartButton/AddToCartButton.tsx";
import FavoriteButton from "../FavoriteButton/FavoriteButton.tsx";


/**
 * ProductCard component
 * Responsible for displaying individual product information
 */
function ProductCard({product}: ProductCardProps) {

  return (
    <div className="relative bg-white rounded-xl shadow-sm overflow-hidden transition-all duration-200 hover:shadow-lg hover:-translate-y-1">
      <FavoriteButton product={product} />
      <Link
        to={`/products/${product.id}`} className="block"
      >
        {/* Product image */}
        <img
          src={product.image}
          alt={product.title}
          className="w-full h-48 object-cover"
        />

        <div className="p-4">

          {/* Product title */}
          <h3 className="font-semibold text-lg line-clamp-2 min-h-[3.5rem]">
            {product.title}
          </h3>

          {/* Product price */}
          <p className="text-2xl font-bold text-blue-600 mt-2">
            ${product.price.toFixed(2)}
          </p>

          {/* Product category */}
          <p className="text-sm text-gray-500 mt-1">
            {product.category}
          </p>
        </div>
      </Link>
      <div className="p-4">
        {/* Add to cart button */}
        <AddToCartButton
          product={product}
          className="w-full py-2.5"
        />
      </div>
    </div>
  );
}

export default ProductCard;