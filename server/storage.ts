import { runtime } from './runtime';
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MongoClient, MongoServerError } from 'mongodb';
import { createClient } from 'redis';
import { z } from 'zod';
import {
  productSchema,
  Product,
  basket,
  Basket,
  mergeOperation,
  receiptLimit,
  userSchema,
  orderSchema,
  reviewSchema,
} from '../src/types';
import { seedProducts } from '../src/data/products';

export const account = userSchema.extend({ hash: z.string() });
export const purchase = orderSchema.extend({
  owner: z.string(),
  basketVersion: basket.shape.version.optional(),
});
type Purchase = z.infer<typeof purchase>;
export const orderKey = (owner: string, id: string) => owner + ':' + id;
export const review = reviewSchema.extend({
  owner: z.string(),
  productId: z.number(),
});
type Row = { _id: string; value: unknown; retiring?: boolean };
class Table<T> {
  protected rows = new Map<string, T>();
  constructor(
    private schema: z.ZodType<T>,
    private name: string,
    private client?: MongoClient,
  ) {}
  protected get db() {
    return this.client?.db().collection<Row>(this.name);
  }
  async get(key: string) {
    const value = this.db
      ? (await this.db.findOne({ _id: key, retiring: { $ne: true } }))?.value
      : this.rows.get(key);
    return value === undefined ? undefined : this.schema.parse(value);
  }
  async list(filter: Partial<T> = {}) {
    const query = Object.fromEntries(
      Object.entries(filter).map(([k, v]) => ['value.' + k, v]),
    );
    if (this.db)
      return (
        await this.db.find({ ...query, retiring: { $ne: true } }).toArray()
      ).map((row) => this.schema.parse(row.value));
    return [...this.rows.values()].filter((row) =>
      Object.entries(filter).every(
        ([k, v]) => Reflect.get(Object(row), k) === v,
      ),
    );
  }
  async put(key: string, input: T, create = false) {
    const value = this.schema.parse(input);
    if (this.db) {
      try {
        if (create) await this.db.insertOne({ _id: key, value });
        else if (this.name === 'products') {
          const result = await this.db.replaceOne(
            { _id: key, retiring: { $ne: true } },
            { value },
          );
          if (!result.matchedCount)
            throw new ConflictException('Product removed');
        } else
          await this.db.replaceOne({ _id: key }, { value }, { upsert: true });
      } catch (e) {
        if (e instanceof MongoServerError && e.code === 11000)
          throw new ConflictException('Already exists');
        throw e;
      }
    } else {
      if (!create && this.name === 'products' && !this.rows.has(key))
        throw new ConflictException('Product removed');
      if (create && this.rows.has(key))
        throw new ConflictException('Already exists');
      this.rows.set(key, value);
    }
    return value;
  }
  async delete(key: string) {
    if (this.db) await this.db.deleteOne({ _id: key });
    else this.rows.delete(key);
  }
}
const storedBasket = basket.extend({
  version: basket.shape.version.default(0),
});
class BasketTable {
  private rows = new Map<string, Basket>();
  private receipts = new Map<string, string[]>();
  private pending = new Map<string, Purchase>();
  constructor(
    private orders: Table<Purchase>,
    private client?: MongoClient,
  ) {}
  private get db() {
    return this.client
      ?.db()
      .collection<{
        _id: string;
        value: Basket;
        pending?: Purchase;
        receipts?: string[];
      }>('baskets');
  }

  // Only remove the outbox entry after the immutable order has been inserted.
  private async project(owner: string, order: Purchase) {
    if (order.owner !== owner) throw Error('Invalid checkout owner');
    const key = orderKey(owner, order.id);
    try {
      await this.orders.put(key, order, true);
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      const saved = await this.orders.get(key);
      if (
        !saved ||
        saved.owner !== owner ||
        saved.basketVersion !== order.basketVersion
      )
        throw error;
    }
    if (this.db)
      await this.db.updateOne(
        { _id: owner, 'pending.id': order.id },
        { $unset: { pending: '' } },
      );
    else if (this.pending.get(owner)?.id === order.id)
      this.pending.delete(owner);
  }
  async recoverAll() {
    if (this.db) {
      for await (const row of this.db.find({ pending: { $exists: true } }))
        await this.project(row._id, purchase.parse(row.pending));
    } else {
      for (const [owner, order] of this.pending)
        await this.project(owner, order);
    }
  }
  async get(key: string) {
    return (await this.snapshot(key)).basket;
  }
  async snapshot(key: string) {
    const row = this.db
      ? await this.db.findOne({ _id: key })
      : {
          value: this.rows.get(key),
          pending: this.pending.get(key),
          receipts: this.receipts.get(key),
        };
    if (row?.pending) await this.project(key, purchase.parse(row.pending));
    return {
      basket: storedBasket.parse(row?.value ?? { cart: [], favorites: [] }),
      receipts: row?.receipts ?? [],
    };
  }
  async invalidateProduct(id: number) {
    if (this.db) {
      await this.db.updateMany(
        { 'value.cart.id': id },
        { $inc: { 'value.version': 1 } },
      );
      return;
    }
    for (const [key, current] of this.rows)
      if (current.cart.some((item) => item.id === id))
        this.rows.set(key, { ...current, version: current.version + 1 });
  }
  async save(
    key: string,
    input: Basket,
    pending?: Purchase,
    merge?: z.infer<typeof mergeOperation>,
  ): Promise<Basket> {
    const { version } = input;
    const value = basket.parse({ ...input, version: version + 1 });
    const conflict = new ConflictException(
      'Basket changed. Refresh and retry.',
    );
    if (
      merge &&
      (version < merge.origin || version - merge.origin >= receiptLimit)
    )
      throw new ConflictException('Guest merge expired');
    if (!this.db) {
      const receipts = this.receipts.get(key) ?? [];
      if (merge && receipts.includes(merge.id)) throw conflict;
      // No await between comparison and replacement.
      if (
        this.pending.has(key) ||
        (this.rows.get(key)?.version ?? 0) !== version
      )
        throw conflict;
      this.rows.set(key, value);
      if (merge)
        this.receipts.set(key, [...receipts, merge.id].slice(-receiptLimit));
      if (pending) {
        this.pending.set(key, pending);
        await this.project(key, pending);
      }
      return value;
    }
    // A missing version is a pre-migration document. Only version zero can insert.
    const filter =
      version === 0
        ? {
            _id: key,
            $or: [
              { 'value.version': 0 },
              { 'value.version': { $exists: false } },
            ],
          }
        : { _id: key, 'value.version': version };
    try {
      const result = await this.db.updateOne(
        {
          ...filter,
          pending: { $exists: false },
          ...(merge ? { receipts: { $ne: merge.id } } : {}),
        },
        {
          $set: pending ? { value, pending } : { value },
          ...(merge
            ? {
                $push: {
                  receipts: { $each: [merge.id], $slice: -receiptLimit },
                },
              }
            : {}),
        },
        { upsert: version === 0 },
      );
      if (!result.matchedCount && !result.upsertedCount) throw conflict;
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000)
        throw conflict;
      throw error;
    }
    if (pending) await this.project(key, pending);
    return value;
  }
}
class ProductTable extends Table<Product> {
  constructor(
    private baskets: BasketTable,
    client?: MongoClient,
  ) {
    super(productSchema, 'products', client);
  }
  override async delete(key: string) {
    // Stop new pricing reads, fence in-flight checkouts, then finish removal.
    if (this.db)
      await this.db.updateOne({ _id: key }, { $set: { retiring: true } });
    else this.rows.delete(key);
    await this.baskets.invalidateProduct(Number(key));
    if (this.db) await this.db.deleteOne({ _id: key, retiring: true });
  }
  async recoverRetirements() {
    if (this.db)
      for await (const row of this.db.find({ retiring: true }))
        await this.delete(row._id);
  }
}
@Injectable()
export class Storage implements OnModuleInit, OnModuleDestroy {
  private mongo = runtime.MONGO_URL
    ? new MongoClient(runtime.MONGO_URL, { serverSelectionTimeoutMS: 5000 })
    : undefined;
  private cache = runtime.REDIS_URL
    ? createClient({
        url: runtime.REDIS_URL,
        disableOfflineQueue: true,
        socket: {
          connectTimeout: 1500,
          reconnectStrategy: (attempt) => Math.min(250 * 2 ** attempt, 5000),
        },
      })
    : undefined;
  users = new Table(account, 'users', this.mongo);
  orders = new Table(purchase, 'orders', this.mongo);
  baskets = new BasketTable(this.orders, this.mongo);
  products = new ProductTable(this.baskets, this.mongo);
  reviews = new Table(review, 'reviews', this.mongo);
  private log = new Logger(Storage.name);
  private cacheReady = false;
  async onModuleInit() {
    if (this.mongo) {
      await this.mongo.connect();
      const db = this.mongo.db();
      await db.collection('orders').createIndex({ 'value.owner': 1 });
      await db.collection('reviews').createIndex({ 'value.productId': 1 });
      await db
        .collection('products')
        .createIndex({ 'value.category': 1, 'value.price': 1 });
    }
    await this.products.recoverRetirements();
    await this.baskets.recoverAll();
    if (this.cache) {
      let degraded = false;
      this.cache.on('error', () => {
        if (!degraded)
          this.log.warn('Redis unavailable, using uncached catalog');
        degraded = true;
        this.cacheReady = false;
      });
      this.cache.on('ready', async () => {
        // Discard snapshots that may predate writes during an outage.
        try {
          await this.cache?.del('explorer:catalog:v1');
          degraded = false;
          this.cacheReady = true;
        } catch {
          this.log.warn('Cache reset failed');
        }
      });
      void this.cache.connect().catch(() => this.log.warn('Redis unavailable'));
    }
    if (
      !this.mongo ||
      !(await this.mongo.db().collection('metadata').findOne({ seed: 1 }))
    ) {
      for (const p of seedProducts)
        if (!(await this.products.get(String(p.id))))
          await this.products.put(String(p.id), p, true);
      if (this.mongo)
        await this.mongo.db().collection('metadata').insertOne({ seed: 1 });
      await this.invalidate();
    }
  }
  async assertReady() {
    if (!this.mongo) {
      if (runtime.NODE_ENV === 'production')
        throw new ServiceUnavailableException('Storage unavailable');
      return;
    }
    try {
      await this.mongo.db().command({ ping: 1 }, { timeoutMS: 1500 });
    } catch {
      throw new ServiceUnavailableException('Storage unavailable');
    }
  }
  async health() {
    await this.assertReady();
    return {
      status: 'ok',
      storage: this.mongo ? 'mongo' : 'memory',
      cache: this.cacheReady && this.cache?.isReady ? 'redis' : 'off',
    };
  }
  async catalog() {
    const key = 'explorer:catalog:v1';
    if (this.cacheReady && this.cache?.isReady) {
      try {
        const cached = await this.cache.get(key);
        if (cached) return z.array(productSchema).parse(JSON.parse(cached));
      } catch {
        this.log.warn('Cache read failed');
      }
    }
    const rows = (await this.products.list()).sort((a, b) => a.id - b.id);
    if (this.cacheReady && this.cache?.isReady)
      await this.cache
        .set(key, JSON.stringify(rows), { EX: 30 })
        .catch(() => this.log.warn('Cache write failed'));
    return rows;
  }
  async invalidate() {
    if (this.cache?.isReady)
      await this.cache
        .del('explorer:catalog:v1')
        .catch(() => this.log.warn('Cache invalidation failed'));
  }
  async onModuleDestroy() {
    await this.mongo?.close();
    if (this.cache?.isOpen) this.cache.destroy();
  }
}
