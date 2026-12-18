import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { request, useSession, logout, signIn, toast } from '../api';
import { userSchema, sessionSchema, orderSchema, Session } from '../types';
import { Status } from '../components/Catalog';
function Profile({ session }: { session: Session }) {
  const syncing = useSession((s) => s.syncing);
  const orders = useQuery({
    queryKey: ['orders', session.user.email],
    queryFn: () => request('orders', orderSchema.array()),
  });
  const profile = useMutation({
    mutationFn: (form: FormData) =>
      request('me', userSchema, 'PUT', { name: form.get('name') }),
    onSuccess: (user) => {
      if (useSession.getState().session?.token !== session.token) return;
      useSession.setState({ session: { ...session, user } });
      toast('Profile updated');
    },
  });
  const cancel = useMutation({
    mutationFn: (id: string) =>
      request('orders/' + id + '/cancel', orderSchema, 'PUT'),
    onSuccess: () => orders.refetch(),
  });
  return (
    <div className="space-y-6">
      <div className="flex justify-between">
        <h1>Account</h1>
        <button
          disabled={syncing}
          onClick={() => {
            if (
              !useSession.getState().syncError ||
              confirm('Unsaved changes will be lost. Sign out?')
            )
              logout();
          }}
        >
          Sign out
        </button>
      </div>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          profile.mutate(new FormData(e.currentTarget));
        }}
      >
        <p>
          {session.user.email} · {session.user.role}
        </p>
        <label>
          Display name
          <input
            name="name"
            required
            minLength={2}
            maxLength={60}
            defaultValue={session.user.name}
          />
        </label>
        <button disabled={profile.isPending} className="secondary">
          Update profile
        </button>
        {profile.error && <p role="alert">{profile.error.message}</p>}
      </form>
      <h2>Orders</h2>
      {cancel.error && <p role="alert">{cancel.error.message}</p>}
      {!orders.data ? (
        <Status error={orders.error} retry={orders.refetch} />
      ) : !orders.data.length ? (
        <p>
          No orders yet. <Link to="/cart">View cart</Link>
        </p>
      ) : (
        orders.data.map((order) => (
          <article key={order.id} className="panel">
            <strong>
              #{order.id.slice(0, 8)} · {order.status}
            </strong>
            <p>{new Date(order.created).toLocaleString()}</p>
            {order.items.map((i) => (
              <p key={i.id}>
                {i.quantity} × {i.title}
              </p>
            ))}
            <p>Total ${(order.totalCents / 100).toFixed(2)}</p>
            {order.status === 'placed' && (
              <button
                className="secondary"
                disabled={cancel.isPending}
                onClick={() => cancel.mutate(order.id)}
              >
                Cancel order
              </button>
            )}
          </article>
        ))
      )}
    </div>
  );
}
export default function Account() {
  const session = useSession((s) => s.session);
  const [register, set] = useState(false);
  const auth = useMutation({
    mutationFn: async (form: FormData) =>
      signIn(
        await request(
          register ? 'register' : 'login',
          sessionSchema,
          'POST',
          Object.fromEntries(form),
        ),
      ),
    onSuccess: () => toast('Signed in'),
  });
  return (
    <section className="max-w-xl mx-auto px-5 py-10">
      {session ? (
        <Profile session={session} />
      ) : (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            auth.mutate(new FormData(e.currentTarget));
          }}
        >
          <h1>{register ? 'Register' : 'Sign in'}</h1>
          {register && (
            <label>
              Display name
              <input required name="name" minLength={2} maxLength={60} />
            </label>
          )}
          <label>
            Email
            <input type="email" autoComplete="email" name="email" required />
          </label>
          <label>
            Password (10+ characters)
            <input
              type="password"
              name="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              minLength={10}
              maxLength={128}
              required
            />
          </label>
          {auth.error && <p role="alert">{auth.error.message}</p>}
          <button className="primary w-full" disabled={auth.isPending}>
            {register ? 'Register' : 'Sign in'}
          </button>
          <button
            type="button"
            onClick={() => {
              auth.reset();
              set(!register);
            }}
          >
            {register ? 'Already registered? Sign in' : 'Create an account'}
          </button>
          <p className="text-sm text-slate-600">
            Portfolio demo. Use a test email and a unique demo password.
          </p>
        </form>
      )}
    </section>
  );
}
