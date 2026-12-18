import ProductImage from '../../components/ProductImage';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  productReadOptions,
  request,
  useSession,
  toast,
  ApiError,
} from '../../api';
import { detailSchema } from '../../types';
import { Grid, Status } from '../../components/Catalog';
import AddToCartButton from '../../components/AddToCartButton/AddToCartButton';
import FavoriteButton from '../../components/FavoriteButton/FavoriteButton';
export default function ProductDetailPage() {
  const { id } = useParams(),
    session = useSession((s) => s.session);
  const { data, error, refetch } = useQuery({
    ...productReadOptions,
    queryKey: ['products', 'detail', id],
    queryFn: () =>
      request('products/' + encodeURIComponent(id ?? ''), detailSchema),
  });
  const review = useMutation({
    mutationFn: (form: FormData) =>
      request('products/' + id + '/review', detailSchema, 'PUT', {
        stars: Number(form.get('stars')),
        text: form.get('text'),
      }),
    onSuccess: () => {
      void refetch();
      toast('Review saved');
    },
  });
  useEffect(() => {
    if (data)
      useSession.setState((s) => ({
        recent: [
          data.product,
          ...s.recent.filter((p) => p.id !== data.product.id),
        ].slice(0, 4),
      }));
  }, [data]);
  return (
    <div className="shell py-10 space-y-8">
      <Link to="/products" className="text-teal-800">
        ← Back to Products
      </Link>
      {error instanceof ApiError && error.status === 404 ? (
        <h1>Product Not Found</h1>
      ) : !data ? (
        <Status error={error} retry={refetch} />
      ) : (
        <>
          <section className="grid md:grid-cols-2 gap-8">
            <div className="relative">
              <FavoriteButton product={data.product} />
              <ProductImage
                product={data.product}
                className="w-full rounded-2xl h-80"
              />
            </div>
            <div className="space-y-5">
              <p>
                {data.product.category} / {data.product.kind}
              </p>
              <h1>{data.product.title}</h1>
              <p className="text-2xl font-bold text-teal-800">
                ${data.product.price.toFixed(2)}
              </p>
              <p>{data.product.description}</p>
              <dl>
                {data.product.attributes.map((a, i) => (
                  <div className="flex justify-between py-2 border-b" key={i}>
                    <dt>{a.name}</dt>
                    <dd>{a.value}</dd>
                  </div>
                ))}
              </dl>
              <AddToCartButton
                key={id}
                product={data.product}
                className="w-full"
              />
            </div>
          </section>
          <section className="panel">
            <h2>Reviews</h2>
            {data.product.rating.count > 0 && (
              <p>
                Catalog rating · {data.product.rating.rate}/5 (
                {data.product.rating.count} ratings)
              </p>
            )}
            {data.reviews.map((r, i) => (
              <p key={i}>
                <strong>
                  {r.name} · {r.stars}/5
                </strong>{' '}
                {r.text}
              </p>
            ))}
            {!data.reviews.length && <p>No community reviews yet.</p>}
            {session ? (
              <form
                key={id}
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  review.mutate(new FormData(e.currentTarget));
                }}
              >
                <label>
                  Stars
                  <select name="stars">
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Your review
                  <textarea
                    name="text"
                    minLength={2}
                    maxLength={500}
                    required
                  />
                </label>
                <button className="secondary" disabled={review.isPending}>
                  Save review
                </button>
                {review.error && <p role="alert">{review.error.message}</p>}
              </form>
            ) : (
              <Link to="/account">Sign in to review</Link>
            )}
          </section>
          {data.recommendations.length > 0 && (
            <section>
              <h2>Related products</h2>
              <Grid items={data.recommendations} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
