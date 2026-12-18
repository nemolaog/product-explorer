import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import {
  checkoutIntent,
  ApiError,
  client,
  request,
  toast,
  useSession,
  refreshBasket,
} from '../../api';
import { orderSchema } from '../../types';
import { CartSummaryProps } from './CartSummary.types';
export default function CartSummary({
  totalItems,
  totalAmount,
}: CartSummaryProps) {
  const session = useSession((s) => s.session),
    navigate = useNavigate();
  const unavailable = useSession((s) => s.unavailable.cart.length > 0);
  const blocked = useSession((s) => s.syncing || !!s.syncError);
  const order = useMutation({
    mutationFn: (intent: ReturnType<typeof checkoutIntent>) => {
      if (!session || useSession.getState().session?.token !== session.token)
        throw Error('Sign in again.');
      return request('orders', orderSchema, 'POST', intent, session.token);
    },
    retry: (count, error) =>
      count < 1 &&
      (error instanceof TypeError ||
        error.name === 'TimeoutError' ||
        (error instanceof ApiError && error.status >= 500)),
    onError: (error) => {
      if (useSession.getState().session?.token !== session?.token) return;
      refreshBasket();
      if (!(error instanceof ApiError) || error.status >= 500) {
        void client.invalidateQueries({ queryKey: ['orders'] });
        toast('Order status unknown. Check your orders before retrying.');
      }
    },
    onSuccess: () => {
      if (useSession.getState().session?.token !== session?.token) return;
      refreshBasket();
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
      {unavailable && (
        <p role="alert">Remove unavailable products before checkout.</p>
      )}
      {session ? (
        <button
          disabled={order.isPending || blocked || unavailable || !totalItems}
          className="primary"
          onClick={() => order.mutate(checkoutIntent())}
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
