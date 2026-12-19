import { Outlet, ScrollRestoration } from 'react-router-dom';
import Header from '../Header/Header';
import { useEffect } from 'react';
import { refreshGuest, refreshBasket, useSession } from '../../api';
export default function Layout() {
  const { message, session, syncError, syncing, mergeExpired } = useSession();
  useEffect(() => {
    const storage = (event: StorageEvent) => {
      if (
        !event.key ||
        event.key === 'product-explorer-cart' ||
        event.key === 'product-explorer-favorites'
      )
        refreshGuest();
    };
    window.addEventListener('storage', storage);
    window.addEventListener('focus', refreshBasket);
    window.addEventListener('online', refreshBasket);
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener('focus', refreshBasket);
      window.removeEventListener('online', refreshBasket);
    };
  }, []);
  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only">
        Skip to content
      </a>
      <Header />
      {session && (
        <div className="shell flex gap-3 items-center justify-end w-full text-sm py-2">
          {mergeExpired && (
            <span role="alert">
              Guest recovery expired. Review your saved items and add missing
              products manually.
            </span>
          )}
          {syncError && (
            <span className="text-red-700" role="alert">
              {syncError}
            </span>
          )}
          <button
            className="text-teal-800 font-semibold"
            onClick={refreshBasket}
            disabled={syncing}
          >
            {syncing
              ? 'Syncing…'
              : syncError
                ? 'Retry sync'
                : 'Refresh cart & favorites'}
          </button>
        </div>
      )}
      <main className="flex-1" id="main">
        <Outlet />
      </main>
      <div
        role="status"
        className="fixed z-50 bottom-5 left-1/2 -translate-x-1/2 pointer-events-none"
      >
        {message && (
          <p className="rounded-xl shadow bg-teal-950 text-white py-3 px-5">
            {message}
          </p>
        )}
      </div>
      <footer className="border-t text-sm text-slate-600 mt-10">
        <div className="shell py-6">
          Product Explorer · Portfolio demo · Simulated orders only
        </div>
      </footer>
      <ScrollRestoration />
    </div>
  );
}
