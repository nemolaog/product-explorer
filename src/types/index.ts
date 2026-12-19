import { z } from 'zod';
export const categoryNames = [
  'Electronics',
  'Clothing',
  'Accessories',
  'Home',
] as const;
export const id = z.int().positive();
export const productInput = z.strictObject({
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().min(3).max(1000),
  price: z.number().positive().max(100000).multipleOf(0.01),
  category: z.enum(categoryNames),
  image: z
    .string()
    .regex(/^https:\/\/(picsum\.photos|images\.unsplash\.com)\//)
    .max(500),
  kind: z.string().trim().min(2).max(50),
  attributes: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        value: z.string().trim().min(1).max(80),
      }),
    )
    .max(12),
  related: z.array(id).max(8),
});
export const productSchema = productInput.extend({
  id,
  rating: z.object({
    rate: z.number().min(0).max(5),
    count: z.int().nonnegative(),
  }),
});
export const legacyProduct = productSchema.extend({
  kind: productInput.shape.kind.default('Other'),
  related: productInput.shape.related.default([]),
  attributes: productInput.shape.attributes.default([]),
});
export type Product = z.infer<typeof productSchema>;
export const sortSchema = z.enum([
  'default',
  'price-low-high',
  'price-high-low',
]);
export const catalogSchema = z.object({
  items: z.array(productSchema),
  total: z.int().nonnegative(),
  page: id,
  pages: id,
});
export const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  role: z.enum(['admin', 'customer']),
});
export const sessionSchema = z.object({ user: userSchema, token: z.string() });
export const line = z.strictObject({ id, quantity: z.int().min(1).max(99) });
export const basket = z.strictObject({
  version: z.int().nonnegative(),
  cart: z.array(line).max(100),
  favorites: z.array(id).max(500),
});
export type Basket = z.infer<typeof basket>;
export const receiptLimit = 32;
export const mergeOperation = z.strictObject({
  id: z.uuid(),
  origin: basket.shape.version,
});
export const basketWrite = basket.extend({ merge: mergeOperation.optional() });
export const basketSnapshot = z.object({
  receipts: z.array(z.uuid()).max(receiptLimit).default([]),
  basket,
  products: productSchema.array(),
});
export const orderSchema = z.object({
  id: z.string(),
  created: z.string(),
  status: z.enum(['placed', 'cancelled']),
  totalCents: z.int(),
  items: z.array(line.extend({ title: z.string(), unitCents: z.int() })),
});
export const reviewSchema = z.object({
  name: z.string(),
  stars: z.int().min(1).max(5),
  text: z.string(),
});
export const detailSchema = z.object({
  product: productSchema,
  recommendations: z.array(productSchema),
  reviews: z.array(reviewSchema),
});
export type CartItem = Product & { quantity: number };
export type Order = z.infer<typeof orderSchema>;
export type Session = z.infer<typeof sessionSchema>;
