import { useState } from 'react';

import { useCartStore } from '../../store/cartStore';
import { AddToCartButtonProps } from './AddToCartButton.types';

/**
 * AddToCartButton component
 * Adds a product to the global cart store and shows temporary success feedback.
 */
function AddToCartButton({ product, className = '' }: AddToCartButtonProps) {
  const addItem = useCartStore((state) => state.addItem);
  const [isAdded, setIsAdded] = useState(false);

  /**
   * Adds the product to cart and temporarily shows an "Added!" state.
   */
  function handleAddToCart() {
    addItem(product);
    setIsAdded(true);

    window.setTimeout(() => {
      setIsAdded(false);
    }, 1000);
  }

  const buttonStateClass = isAdded
    ? 'bg-green-600 text-white shadow-green-200 hover:bg-green-700 focus-visible:ring-green-500'
    : 'bg-blue-600 text-white hover:bg-blue-700 hover:shadow-lg focus-visible:ring-blue-500';

  return (
    <button
      type="button"
      onClick={handleAddToCart}
      className={`${className} rounded-lg font-semibold shadow-md transition-all duration-200 transform active:scale-95 active:translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${buttonStateClass}`}
    >
      {isAdded ? 'Added!' : 'Add to Cart'}
    </button>
  );
}

export default AddToCartButton;