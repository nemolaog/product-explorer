import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { catalogSchema, categoryNames, sortSchema } from '../../types';
import { Grid, Status } from '../../components/Catalog';
import ProductFilters from '../../components/ProductFilters/ProductFilters';
import SearchBar from '../../components/SearchBar/SearchBar';
import EmptyState from '../../components/EmptyState';
import { productReadOptions, request } from '../../api';
export default function ProductsPage() {
  const [params, set] = useSearchParams();
  const [query, updateQuery] = useState(params.toString());
  useEffect(() => {
    const timer = setTimeout(() => updateQuery(params.toString()), 200);
    return () => clearTimeout(timer);
  }, [params]);
  const { data, error, refetch } = useQuery({
    ...productReadOptions,
    queryKey: ['products', query],
    queryFn: () => request('products?' + query, catalogSchema),
  });
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if (
      !value ||
      (value === 'default' && key === 'sort') ||
      (value === 'all' && key === 'category')
    )
      next.delete(key);
    else next.set(key, value);
    set(next, { replace: key === 'q', preventScrollReset: key !== 'page' });
  }
  return (
    <section className="shell py-10">
      <h1 className="mb-6">Explore products</h1>
      <SearchBar
        value={params.get('q') ?? ''}
        onChange={(v) => change('q', v)}
        placeholder="Search products, categories or descriptions"
      />
      <ProductFilters
        categories={[...categoryNames]}
        selectedCategory={params.get('category') ?? 'all'}
        sortOption={sortSchema.catch('default').parse(params.get('sort'))}
        onCategoryChange={(v) => change('category', v)}
        onSortChange={(v) => change('sort', v)}
        onResetFilters={() => set({})}
      />
      {params.toString() !== query ? (
        <Status />
      ) : !data ? (
        <Status error={error} retry={refetch} />
      ) : data.total === 0 ? (
        <EmptyState
          title="No products found"
          description="Try another search or clear your filters."
        />
      ) : (
        <>
          <p className="mb-5 text-slate-600" role="status">
            {data.total} {data.total === 1 ? 'product' : 'products'} · Page{' '}
            {data.page} of {data.pages}
          </p>
          <Grid items={data.items} />
          <div className="flex gap-5 justify-center mt-8">
            {[-1, 1].map((d) => (
              <button
                className="secondary"
                key={d}
                disabled={data.page + d < 1 || data.page + d > data.pages}
                onClick={() => change('page', String(data.page + d))}
              >
                {d < 0 ? 'Previous' : 'Next'}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
