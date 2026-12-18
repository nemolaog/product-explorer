import { guestMerge, setSignedIn } from './store/guest';
import { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { z } from 'zod';
import { basket, basketSnapshot, Basket, Session, Product } from './types';
import { reconcile, sameItems } from './utils/basket';
import { totals, useCartStore } from './store/cartStore';
import { useFavoriteStore } from './store/favoriteStore';
export const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: false } },
});
export const useSession = create<{
  session?: Session;
  message: string;
  syncing?: boolean;
  syncError?: string;
  unavailable: Pick<Basket, 'cart' | 'favorites'>;
  recent: Product[];
}>(() => ({
  message: '',
  recent: [],
  unavailable: { cart: [], favorites: [] },
}));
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
// Vite can serve the storefront while Nest is still compiling.
export const productReadOptions = {
  retry: (failures: number, error: Error) =>
    failures < (import.meta.env.DEV ? 9 : 3) &&
    (error instanceof TypeError ||
      (error instanceof ApiError &&
        [500, 502, 503, 504].includes(error.status))),
  retryDelay: (attempt: number) => Math.min(400 * 2 ** attempt, 2000),
};

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  method = 'GET',
  body?: unknown,
  token = useSession.getState().session?.token,
) {
  const response = await fetch('/api/' + path, {
    method,
    ...(path.startsWith('basket') || (path === 'orders' && method === 'POST')
      ? { signal: AbortSignal.timeout(12000) }
      : {}),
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
  const parsed = schema.parse(data);
  if (token && active?.token === token && method !== 'GET') {
    if (path === 'basket') active.notices?.postMessage('basket');
    if (path === 'orders' || path.startsWith('orders/'))
      active.notices?.postMessage('orders');
  }
  return parsed;
}
export const cartLines = () =>
  useCartStore.getState().items.map(({ id, quantity }) => ({ id, quantity }));

type Snapshot = z.infer<typeof basketSnapshot>;
type Channel = {
  notices?: BroadcastChannel;
  finishMerge?: () => void;
  checkout?: { version: number; key: string };
  token: string;
  base: Basket;
  applying: boolean;
  running: boolean;
  dirty: boolean;
  refresh: boolean;
};
let active: Channel | undefined;
export function checkoutIntent() {
  const ch = active;
  const state = useSession.getState();
  if (!ch || state.syncing || state.syncError || state.unavailable.cart.length)
    throw Error('Review the cart before checking out.');
  const version = ch.base.version;
  if (ch.checkout?.version !== version)
    ch.checkout = { version, key: crypto.randomUUID() };
  return {
    cart: cartLines(),
    basketVersion: version,
    requestId: ch.checkout.key,
  };
}
let queue = Promise.resolve();
const local = (version: number): Basket => ({
  version,
  cart: cartLines(),
  favorites: useFavoriteStore.getState().items.map((p) => p.id),
});
const read = (token: string) =>
  request('basket/snapshot', basketSnapshot, 'GET', undefined, token);

function desired(ch: Channel): Basket {
  const data = local(ch.base.version);
  const missing = useSession.getState().unavailable;
  for (const line of missing.cart)
    if (!data.cart.some((i) => i.id === line.id)) data.cart.push(line);
  for (const id of missing.favorites)
    if (!data.favorites.includes(id)) data.favorites.push(id);
  return data;
}
function display(channel: Channel, value: Basket, products: Product[]) {
  const byId = new Map(products.map((p) => [p.id, p]));
  // Only unsaved local additions may use cached details.
  const known = new Set([
    ...channel.base.cart.map((i) => i.id),
    ...channel.base.favorites,
  ]);
  for (const p of [
    ...useCartStore.getState().items,
    ...useFavoriteStore.getState().items,
  ])
    if (!known.has(p.id)) byId.set(p.id, p);
  useSession.setState({
    unavailable: {
      cart: value.cart.filter((i) => !byId.has(i.id)),
      favorites: value.favorites.filter((id) => !byId.has(id)),
    },
  });
  const items = value.cart.flatMap(({ id, quantity }) => {
    const p = byId.get(id);
    return p ? [{ ...p, quantity }] : [];
  });
  const saved = value.favorites.flatMap((id) => byId.get(id) ?? []);
  channel.applying = true;
  try {
    useCartStore.setState(totals(items));
    useFavoriteStore.setState({ items: saved, totalItems: saved.length });
  } finally {
    channel.applying = false;
  }
}

function adopt(channel: Channel, snapshot: Snapshot) {
  const remote = snapshot.basket;
  // Include edits made while the request was in flight.
  const { merged, conflicts } = reconcile(
    channel.base,
    desired(channel),
    remote,
  );
  channel.base = remote;
  display(channel, merged, snapshot.products);
  channel.dirty = !sameItems(merged, remote);
  if (conflicts.length)
    toast(
      'Cart changed on another device. Review the latest quantities before editing again.',
    );
}

async function drain(channel: Channel) {
  let retries = 0;
  try {
    while (active === channel && (channel.dirty || channel.refresh)) {
      if (channel.refresh) {
        channel.refresh = false;
        const snapshot = await read(channel.token);
        if (active !== channel) return;
        adopt(channel, snapshot);
        continue;
      }
      const data = desired(channel);
      channel.dirty = false;
      if (sameItems(channel.base, data)) continue;
      try {
        channel.base = await request(
          'basket',
          basket,
          'PUT',
          data,
          channel.token,
        );
        if (channel.finishMerge) {
          channel.finishMerge();
          channel.finishMerge = undefined;
          channel.refresh = true;
        }
        retries = 0;
      } catch (error) {
        if (
          !(error instanceof ApiError && error.status === 409) ||
          ++retries > 2
        )
          throw error;
        channel.refresh = true;
      }
    }
    if (active === channel && channel.finishMerge) {
      channel.finishMerge();
      channel.finishMerge = undefined;
    }
  } catch {
    if (active === channel) {
      channel.dirty = true;
      channel.refresh = true;
      useSession.setState({
        syncError: 'Sync interrupted. Retry to check your saved items.',
      });
    }
  } finally {
    channel.running = false;
    if (active === channel) useSession.setState({ syncing: false });
  }
}
function schedule(refresh: boolean) {
  const ch = active;
  if (!ch || ch.applying) return;
  if (refresh) ch.refresh = true;
  else ch.dirty = true;
  if (ch.running) return;
  ch.running = true;
  useSession.setState({ syncing: true, syncError: undefined });
  queue = drain(ch);
}
export function removeUnavailable(section: 'cart' | 'favorites', id?: number) {
  const { cart, favorites } = useSession.getState().unavailable;
  useSession.setState({
    unavailable: {
      cart:
        section === 'cart'
          ? cart.filter((i) => id !== undefined && i.id !== id)
          : cart,
      favorites:
        section === 'favorites'
          ? favorites.filter((i) => id !== undefined && i !== id)
          : favorites,
    },
  });
  if (id !== undefined) schedule(false);
  else if (section === 'cart') useCartStore.getState().clearCart();
  else useFavoriteStore.getState().clearFavorites();
}
export function refreshGuest() {
  if (
    active ||
    typeof window === 'undefined' ||
    !useCartStore.persist ||
    !useFavoriteStore.persist
  )
    return;
  void useCartStore.persist.rehydrate();
  void useFavoriteStore.persist.rehydrate();
}

async function withGuestLock(action: () => void) {
  const run = () => {
    refreshGuest();
    action();
  };
  if (navigator.locks)
    await navigator.locks.request('product-explorer-guest', run);
  else run();
}

export function editBasket(action: () => void) {
  if (active) return action();
  void withGuestLock(() => {
    if (!active) action();
  }).catch(() => toast('Could not update guest items.'));
}

export function refreshBasket() {
  schedule(true);
}
useCartStore.subscribe(() => schedule(false));
useFavoriteStore.subscribe(() => schedule(false));

export async function signIn(session: Session) {
  await queue;
  const snapshot = await read(session.token);
  await withGuestLock(() => {
    if (active) throw Error('Already signed in');
    startSession(session, snapshot);
  });
}
function startSession(session: Session, snapshot: Snapshot) {
  const base = snapshot.basket;
  const recovery = guestMerge(session.user.email, local(0));
  const quantities = new Map(base.cart.map((i) => [i.id, i.quantity]));
  for (const { id, quantity } of recovery.contribution.cart)
    quantities.set(id, Math.max(quantity, quantities.get(id) ?? 0));
  const merged: Basket = {
    version: base.version,
    cart: Array.from(quantities, ([id, quantity]) => ({ id, quantity })),
    favorites: [
      ...new Set([...base.favorites, ...recovery.contribution.favorites]),
    ],
  };
  if (!basket.safeParse(merged).success)
    throw Error('Reduce saved items before signing in');
  const merging = !sameItems(merged, base);
  if (merging) recovery.save();
  else recovery.done();
  const channel: Channel = {
    finishMerge: merging ? recovery.done : undefined,
    token: session.token,
    base,
    applying: false,
    running: false,
    dirty: false,
    refresh: false,
  };
  setSignedIn(true);
  active = channel;
  if (typeof BroadcastChannel !== 'undefined') {
    const notices = new BroadcastChannel(
      'product-explorer:' + session.user.email,
    );
    channel.notices = notices;
    notices.onmessage = ({ data }) => {
      if (active !== channel) return;
      if (data === 'orders')
        void client.invalidateQueries({
          queryKey: ['orders', session.user.email],
        });
      if (data === 'basket' || data === 'orders') refreshBasket();
    };
  }
  display(channel, merged, snapshot.products);
  useSession.setState({ session, syncError: undefined });
  if (merging) schedule(false);
  useCartStore.persist?.clearStorage();
  useFavoriteStore.persist?.clearStorage();
}

export function logout() {
  active?.notices?.close();
  active = undefined;
  useSession.setState({
    session: undefined,
    unavailable: { cart: [], favorites: [] },
    recent: [],
    syncing: false,
    syncError: undefined,
  });
  useCartStore.getState().clearCart();
  useFavoriteStore.getState().clearFavorites();
  setSignedIn(false);
  refreshGuest();
  client.clear();
}
