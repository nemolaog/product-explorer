import { Link } from 'react-router-dom';
export default function NotFound() {
  return (
    <div className="shell py-12">
      <h1>404 Page Not Found</h1>
      <Link className="primary mt-6" to="/products">
        Browse Products
      </Link>
    </div>
  );
}
