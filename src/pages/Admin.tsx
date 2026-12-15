import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { client, request, toast, useSession } from '../api';
import {
  categoryNames,
  productInput,
  productSchema,
  Product,
  catalogSchema,
} from '../types';
import { Status } from '../components/Catalog';
import { z } from 'zod';
export default function Admin() {
  const admin = useSession((s) => s.session?.user.role === 'admin');
  const [page, setPage] = useState(1),
    [editing, set] = useState<Product>();
  const summary = useQuery({
    queryKey: ['products', 'summary'],
    enabled: admin,
    staleTime: 0,
    queryFn: () =>
      request(
        'admin/summary',
        z.object({
          products: z.int(),
          classified: z.int(),
          active: z.int(),
          totalCents: z.int(),
        }),
      ),
  });
  const [revision, resetForm] = useState(0);
  const list = useQuery({
    queryKey: ['products', 'admin', page],
    queryFn: () => request('products?limit=10&page=' + page, catalogSchema),
    enabled: admin,
  });
  const mutation = useMutation({
    mutationFn: async (action: FormData | number) => {
      if (typeof action === 'number') {
        await request(
          'products/' + action,
          z.object({ id: z.number() }),
          'DELETE',
        );
        return;
      }
      const fields = Object.fromEntries(action);
      const attributes = String(fields.attributes)
        .split('\n')
        .filter(Boolean)
        .map((row) => {
          const [name, ...values] = row.split('=');
          return { name, value: values.join('=') };
        });
      const parsed = productInput.safeParse({
        ...fields,
        price: Number(fields.price),
        attributes,
        related: String(fields.related).split(',').filter(Boolean).map(Number),
      });
      if (!parsed.success)
        throw Error(
          parsed.error.issues
            .map((i) => i.path.join('.') + ' ' + i.message)
            .join('; '),
        );
      await request(
        editing ? 'products/' + editing.id : 'products',
        productSchema,
        editing ? 'PUT' : 'POST',
        parsed.data,
      );
    },
    onSuccess: () => {
      set(undefined);
      resetForm((v) => v + 1);
      void client.invalidateQueries({ queryKey: ['products'] });
      toast('Catalog updated');
    },
  });
  if (!admin)
    return <p className="shell py-8">Administrator access required.</p>;
  return (
    <section className="shell py-8">
      <h1>Catalog dashboard</h1>
      {summary.data ? (
        <dl className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Object.entries({
            Products: summary.data.products,
            'With attributes & links': summary.data.classified,
            'Active orders': summary.data.active,
            'Demo order value':
              '$' + (summary.data.totalCents / 100).toFixed(2),
          }).map(([k, v]) => (
            <div className="panel" key={k}>
              <dt>{k}</dt>
              <dd className="text-2xl font-bold text-teal-800">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <Status error={summary.error} retry={summary.refetch} />
      )}
      <div className="grid md:grid-cols-2 gap-6 mt-6">
        <div className="panel">
          {!list.data ? (
            <Status error={list.error} retry={list.refetch} />
          ) : (
            <>
              <h2>{list.data.total} products</h2>
              {list.data.items.map((p) => (
                <div
                  key={p.id}
                  className="flex gap-3 border-b py-3 items-center"
                >
                  <span className="flex-1 break-all">
                    #{p.id} · {p.title}
                  </span>
                  <button onClick={() => set(p)}>Edit</button>
                  <button
                    className="text-red-700"
                    disabled={mutation.isPending}
                    onClick={() => {
                      if (confirm('Delete ' + p.title + '?'))
                        mutation.mutate(p.id);
                    }}
                  >
                    Delete
                  </button>
                </div>
              ))}
              <button
                disabled={list.data.page === 1}
                onClick={() => setPage(list.data.page - 1)}
              >
                Previous
              </button>{' '}
              ·{' '}
              <button
                disabled={list.data.pages === list.data.page}
                onClick={() => setPage(list.data.page + 1)}
              >
                Next
              </button>
            </>
          )}
        </div>
        <form
          key={editing?.id ?? revision}
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate(new FormData(e.currentTarget));
          }}
        >
          <h2>{editing ? 'Edit product' : 'New product'}</h2>
          <label>
            Title
            <input name="title" required defaultValue={editing?.title} />
          </label>
          <label>
            Price
            <input
              name="price"
              required
              type="number"
              step="0.01"
              min="0.01"
              defaultValue={editing?.price}
            />
          </label>
          <label>
            Category
            <select name="category" defaultValue={editing?.category}>
              {categoryNames.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Product type
            <input name="kind" required defaultValue={editing?.kind} />
          </label>
          <label>
            Description
            <textarea
              name="description"
              required
              defaultValue={editing?.description}
            />
          </label>
          <label>
            Image URL (Picsum uses type icons, Unsplash displays photos)
            <input
              name="image"
              type="url"
              required
              defaultValue={
                editing?.image ?? 'https://picsum.photos/id/20/600/600'
              }
            />
          </label>
          <label>
            Attributes (one name=value per line)
            <textarea
              name="attributes"
              defaultValue={editing?.attributes
                .map((a) => a.name + '=' + a.value)
                .join('\n')}
            />
          </label>
          <label>
            Related IDs (comma separated)
            <input name="related" defaultValue={editing?.related.join(',')} />
          </label>
          {mutation.error && <p role="alert">{mutation.error.message}</p>}
          <button className="primary" disabled={mutation.isPending}>
            Save product
          </button>{' '}
          {editing && (
            <button type="button" onClick={() => set(undefined)}>
              Cancel
            </button>
          )}
        </form>
      </div>
    </section>
  );
}
