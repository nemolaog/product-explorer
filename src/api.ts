import { setSignedIn } from './store/guest';
import { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { z } from 'zod';
import { basket, productSchema, Session, Product } from './types';
import { totals, useCartStore } from './store/cartStore';
import { useFavoriteStore } from './store/favoriteStore';
export const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: false } },
});
export const useSession = create<{
  session?: Session;
  message: string;
  recent: Product[];
}>(() => ({ message: '', recent: [] }));
let timer: ReturnType<typeof setTimeout>;
export function toast(message: string) {
  clearTimeout(timer);
  useSession.setState({ message });
  timer = setTimeout(() => useSession.setState({ message: '' }), 3500);
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  method = 'GET',
  body?: unknown,
  token = useSession.getState().session?.token,
) {
  const response = await fetch('/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (
      response.status === 401 &&
      token &&
      token === useSession.getState().session?.token
    )
      logout();
    throw new ApiError(
      response.status,
      z.object({ message: z.string() }).safeParse(data).data?.message ??
        'Service unavailable',
    );
  }
  return schema.parse(data);
}
export const cartLines = () =>
  useCartStore.getState().items.map(({ id, quantity }) => ({ id, quantity }));
let queue = Promise.resolve();
function sync() {
  const token = useSession.getState().session?.token;
  if (!token) return;
  const data = {
    cart: cartLines(),
    favorites: useFavoriteStore.getState().items.map((p) => p.id),
  };
  queue = queue
    .then(async () => {
      await request('basket', basket, 'PUT', data, token);
    })
    .catch(() => toast('Could not sync your saved items.'));
}
useCartStore.subscribe(sync);
useFavoriteStore.subscribe(sync);
export async function signIn(session: Session) {
  await queue;
  const { cart, favorites } = await request(
    'basket',
    basket,
    'GET',
    undefined,
    session.token,
  );
  const fetched = new Map(
    (
      await request(
        'basket/products',
        productSchema.array(),
        'GET',
        undefined,
        session.token,
      )
    ).map((product) => [product.id, product]),
  );
  const saved = new Map(
    useFavoriteStore.getState().items.map((p) => [p.id, p]),
  );
  for (const id of favorites) {
    const product = fetched.get(id);
    if (product) saved.set(id, product);
  }
  const items = new Map(useCartStore.getState().items.map((p) => [p.id, p]));
  for (const { id, quantity } of cart) {
    const p = fetched.get(id);
    if (p)
      items.set(id, {
        ...p,
        quantity: Math.max(quantity, items.get(id)?.quantity ?? 0),
      });
  }
  if (items.size > 100 || saved.size > 500)
    throw Error('Reduce saved items before signing in');
  setSignedIn(true);
  useCartStore.setState(totals([...items.values()]));
  useFavoriteStore.setState({
    items: [...saved.values()],
    totalItems: saved.size,
  });
  useSession.setState({ session });
  sync();
  useCartStore.persist.clearStorage();
  useFavoriteStore.persist.clearStorage();
}
export function logout() {
  setSignedIn(false);
  useSession.setState({ session: undefined, recent: [] });
  useCartStore.getState().clearCart();
  useFavoriteStore.getState().clearFavorites();
  client.clear();
}
