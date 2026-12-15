import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { cartLines, client, request, toast, useSession } from '../../api';
import { orderSchema } from '../../types';
import { useCartStore } from '../../store/cartStore';
import { CartSummaryProps } from './CartSummary.types';
export default function CartSummary({
  totalItems,
  totalAmount,
}: CartSummaryProps) {
  const session = useSession((s) => s.session),
    navigate = useNavigate();
  const [requestId] = useState(() => crypto.randomUUID());
  const order = useMutation({
    mutationFn: () =>
      request('orders', orderSchema, 'POST', { cart: cartLines(), requestId }),
    onSuccess: () => {
      useCartStore.getState().clearCart();
      void client.invalidateQueries({ queryKey: ['orders'] });
      toast('Demo order placed');
      navigate('/account');
    },
  });
  return (
    <section className="panel mt-6">
      <h2>
        {totalItems} items · ${totalAmount.toFixed(2)}
      </h2>
      <p>
        Simulated checkout · No payment or shipping. Final prices are calculated
        by the server.
      </p>
      {session ? (
        <button
          disabled={order.isPending}
          className="primary"
          onClick={() => order.mutate()}
        >
          Place demo order
        </button>
      ) : (
        <Link className="primary" to="/account">
          Sign in to checkout
        </Link>
      )}
      {order.error && <p role="alert">{order.error.message}</p>}
    </section>
  );
}
