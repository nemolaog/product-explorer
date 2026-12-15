import { createBrowserRouter } from 'react-router-dom';
import Home from './pages/Home/HomePage.tsx';
import ProductsPage from './pages/Products/ProductsPage';
import ProductDetailPage from './pages/ProductDetail/ProductDetailPage';
import NotFound from './pages/NotFound';
import Layout from './components/Layout/Layout';
import CartPage from './pages/Cart/CartPage';

const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    hydrateFallbackElement: <p role="status">Loading…</p>,
    children: [
      {
        path: 'favorites',
        lazy: async () => ({
          Component: (await import('./pages/FavoritesPage')).default,
        }),
      },
      {
        path: 'account',
        lazy: async () => ({
          Component: (await import('./pages/Account')).default,
        }),
      },
      {
        path: 'admin',
        lazy: async () => ({
          Component: (await import('./pages/Admin')).default,
        }),
      },
      {
        path: 'cart',
        element: <CartPage />, //cart
      },
      {
        path: '/',
        element: <Home />, // homepage
      },
      {
        path: '/products',
        element: <ProductsPage />, // product list page
      },
      {
        path: '/products/:id',
        element: <ProductDetailPage />, // solo product page
      },
      {
        path: '*', // 404
        element: <NotFound />,
      },
    ],
  },
]);

export default router;
