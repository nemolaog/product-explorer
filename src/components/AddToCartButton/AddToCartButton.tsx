import { useState, useRef, useEffect } from 'react';
import { useCartStore } from '../../store/cartStore';
import { AddToCartButtonProps } from './AddToCartButton.types';
import { editBasket, toast } from '../../api';
export default function AddToCartButton({
  product,
  className,
}: AddToCartButtonProps) {
  const [added, set] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function add() {
    const store = useCartStore.getState(),
      count = store.totalItems;
    store.addItem(product);
    if (count === useCartStore.getState().totalItems)
      return toast('Cart limit reached');
    toast(product.title + ' added to cart');
    set(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => set(false), 1000);
  }
  return (
    <button
      type="button"
      className={'primary ' + className}
      onClick={() => editBasket(add)}
    >
      {added ? 'Added!' : 'Add to Cart'}
    </button>
  );
}
