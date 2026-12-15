import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  ConflictException,
} from '@nestjs/common';
import { MongoClient, MongoServerError } from 'mongodb';
import { createClient } from 'redis';
import { z } from 'zod';
import {
  productSchema,
  basket,
  userSchema,
  orderSchema,
  reviewSchema,
} from '../src/types';
import { seedProducts } from '../src/data/products';

export const account = userSchema.extend({ hash: z.string() });
export const purchase = orderSchema.extend({ owner: z.string() });
export const review = reviewSchema.extend({
  owner: z.string(),
  productId: z.number(),
});
type Row = { _id: string; value: unknown };
class Table<T> {
  private rows = new Map<string, T>();
  constructor(
    private schema: z.ZodType<T>,
    private name: string,
    private client?: MongoClient,
  ) {}
  private get db() {
    return this.client?.db().collection<Row>(this.name);
  }
  async get(key: string) {
    const value = this.db
      ? (await this.db.findOne({ _id: key }))?.value
      : this.rows.get(key);
    return value === undefined ? undefined : this.schema.parse(value);
  }
  async list(filter: Partial<T> = {}) {
    const query = Object.fromEntries(
      Object.entries(filter).map(([k, v]) => ['value.' + k, v]),
    );
    if (this.db)
      return (await this.db.find(query).toArray()).map((row) =>
        this.schema.parse(row.value),
      );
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
        else
          await this.db.replaceOne({ _id: key }, { value }, { upsert: true });
      } catch (e) {
        if (e instanceof MongoServerError && e.code === 11000)
          throw new ConflictException('Already exists');
        throw e;
      }
    } else {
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
@Injectable()
export class Storage implements OnModuleInit, OnModuleDestroy {
  private mongo = process.env.MONGO_URL
    ? new MongoClient(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 })
    : undefined;
  private cache = process.env.REDIS_URL
    ? createClient({
        url: process.env.REDIS_URL,
        disableOfflineQueue: true,
        socket: {
          connectTimeout: 1500,
          reconnectStrategy: (attempt) => Math.min(250 * 2 ** attempt, 5000),
        },
      })
    : undefined;
  products = new Table(productSchema, 'products', this.mongo);
  users = new Table(account, 'users', this.mongo);
  orders = new Table(purchase, 'orders', this.mongo);
  baskets = new Table(basket, 'baskets', this.mongo);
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
    if (this.cache) {
      this.cache.on('error', () => {
        if (this.cacheReady) this.log.warn('Using uncached catalog');
        this.cacheReady = false;
      });
      this.cache.on('ready', async () => {
        // Discard snapshots that may predate writes during an outage.
        try {
          await this.cache?.del('explorer:catalog:v1');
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
  async health() {
    if (this.mongo) await this.mongo.db().command({ ping: 1 });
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
