import { editBasket, useSession, removeUnavailable } from '../../api';
import { Link } from 'react-router-dom';
import { useCartStore } from '../../store/cartStore';
import CartItem from '../../components/CartItem/CartItem';
import CartSummary from '../../components/CartSummary/CartSummary';
import EmptyState from '../../components/EmptyState.tsx';
/**
 * CartPage component
 * Displays all products currently added to the shopping cart.
 */
function CartPage() {
  const items = useCartStore((state) => state.items);
  const totalItems = useCartStore((state) => state.totalItems);
  const totalAmount = useCartStore((state) => state.totalAmount);
  const removeItem = useCartStore((state) => state.removeItem);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const missing = useSession((s) => s.unavailable.cart);
  /**
   * Renders an empty cart message when there are no cart items.
   */
  if (!items.length && !missing.length) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-8">
        <h1 className="text-4xl font-bold text-gray-900 mb-6">Shopping Cart</h1>

        <EmptyState
          title="Your cart is empty"
          description="Add some products to your cart before checking out."
          action={
            <Link
              to="/products"
              className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition"
            >
              Browse Products
            </Link>
          }
        />
      </div>
    );
  }
  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-4xl font-bold text-gray-900">Shopping Cart</h1>

        {/* Clears all cart items */}
        <button
          type="button"
          onClick={() => {
            if (confirm('Clear the cart?'))
              editBasket(() => removeUnavailable('cart'));
          }}
          className="text-red-600 hover:text-red-700 font-medium"
        >
          Clear Cart
        </button>
      </div>

      {/* CartItem*/}
      <div className="space-y-4">
        {missing.map(({ id, quantity }) => (
          <div className="panel flex justify-between gap-3 flex-wrap" key={id}>
            <div>
              <h2>Unavailable product #{id}</h2>
              <p>Quantity {quantity} · Excluded from subtotal</p>
            </div>
            <button
              className="text-red-700"
              onClick={() => removeUnavailable('cart', id)}
            >
              Remove unavailable product #{id}
            </button>
          </div>
        ))}
        {items.map((item) => (
          <CartItem
            key={item.id}
            item={item}
            onRemove={(id) => editBasket(() => removeItem(id))}
            onUpdateQuantity={(id, n) =>
              editBasket(() => {
                const current = useCartStore
                  .getState()
                  .items.find((line) => line.id === id);
                if (current)
                  updateQuantity(id, current.quantity + (n - item.quantity));
              })
            }
          />
        ))}
      </div>
      {/* Item subtotal CartTotal*/}
      <CartSummary totalItems={totalItems} totalAmount={totalAmount} />
    </div>
  );
}

export default CartPage;
