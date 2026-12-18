import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  Headphones,
  Shirt,
  House,
  Watch,
} from 'lucide-react';
import { productReadOptions, request, useSession } from '../../api';
import { Grid, Status } from '../../components/Catalog';
import { categoryNames, catalogSchema } from '../../types';

const categoryIcons = {
  Electronics: Headphones,
  Clothing: Shirt,
  Accessories: Watch,
  Home: House,
};

export default function HomePage() {
  const recent = useSession((s) => s.recent);
  const { data, error, refetch } = useQuery({
    ...productReadOptions,
    queryKey: ['products', 'featured'],
    queryFn: () => request('products?limit=4', catalogSchema),
  });
  return (
    <div className="shell py-7 space-y-9">
      <section className="hero-panel grid md:grid-cols-2 gap-8 items-center">
        <div>
          <h1 className="mb-5">
            <span className="block uppercase text-xs tracking-[.25em] font-bold text-teal-200 mb-4">
              Welcome to
            </span>
            <span className="block text-4xl sm:text-5xl lg:text-6xl tracking-tight">
              Product Explorer
            </span>
          </h1>
          <p className="mb-7 text-teal-50 max-w-sm">
            Discover useful gear, compare the details and save your favorites
            for later.
          </p>
          <Link
            className="secondary gap-3 focus-visible:outline-white"
            to="/products"
          >
            Browse Products <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {categoryNames.map((name) => {
            const Icon = categoryIcons[name];
            return (
              <Link
                key={name}
                to={'/products?category=' + name}
                className="tile"
              >
                <span className="flex w-full justify-between items-start">
                  <Icon
                    className="size-7 sm:size-9"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <ArrowUpRight size={17} aria-hidden="true" />
                </span>
                <span>{name}</span>
              </Link>
            );
          })}
        </div>
      </section>
      {recent.length > 0 && (
        <section>
          <h2>Recently viewed</h2>
          <Grid items={recent} />
        </section>
      )}
      <section>
        <div className="flex items-baseline justify-between">
          <h2>Featured picks</h2>
          <Link
            className="inline-flex gap-2 items-center font-medium text-teal-800 hover:underline"
            to="/products"
          >
            View all <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        {data ? (
          <Grid items={data.items} />
        ) : (
          <Status error={error} retry={refetch} />
        )}
      </section>
    </div>
  );
}
