import { Outlet, ScrollRestoration } from 'react-router-dom';
import Header from '../Header/Header';
import { useSession } from '../../api';
export default function Layout() {
  const message = useSession((s) => s.message);
  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only">
        Skip to content
      </a>
      <Header />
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
