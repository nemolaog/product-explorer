import { Link, NavLink } from 'react-router-dom';
import { Layers, ShoppingBag, Heart, UserRound } from 'lucide-react';
import { useCartStore } from '../../store/cartStore';
import { useFavoriteStore } from '../../store/favoriteStore';
import useScrollDirection from '../../hooks/useScrollDirection';
import { useSession } from '../../api';
export default function Header() {
  const missing = useSession((s) => s.unavailable);
  const cart =
      useCartStore((s) => s.totalItems) +
      missing.cart.reduce((n, item) => n + item.quantity, 0),
    saved = useFavoriteStore((s) => s.totalItems) + missing.favorites.length,
    session = useSession((s) => s.session);
  return (
    <header
      className={
        'sticky top-0 z-50 border-b bg-white transition-transform focus-within:translate-y-0 ' +
        (useScrollDirection() === 'down' ? '-translate-y-full' : '')
      }
    >
      <div className="shell flex items-center justify-between gap-3 flex-wrap py-4">
        <Link
          className="flex items-center gap-2 font-bold text-xl tracking-tight"
          to="/"
        >
          <Layers className="text-teal-700" /> Product Explorer
        </Link>
        <nav className="flex flex-wrap gap-4 text-sm items-center">
          <NavLink to="/products">Products</NavLink>
          <NavLink to="/favorites">
            <Heart size={17} /> Favorites {saved || ''}
          </NavLink>
          <NavLink to="/cart">
            <ShoppingBag size={17} /> Cart {cart || ''}
          </NavLink>
          <NavLink to="/account">
            <UserRound size={17} />
            {session ? 'Account' : 'Sign in'}
          </NavLink>
          {session?.user.role === 'admin' && (
            <NavLink to="/admin">Admin</NavLink>
          )}
        </nav>
      </div>
    </header>
  );
}
