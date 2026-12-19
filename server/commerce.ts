import {
  Body,
  Controller,
  Headers,
  Get,
  Post,
  Put,
  Param,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiBody,
  ApiConflictResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { openapi } from './openapi';
import { Storage, orderKey, purchase } from './storage';
import { Identity } from './auth';
import { basket, basketWrite, basketSnapshot, orderSchema } from '../src/types';
import { sameItems } from '../src/utils/basket';
const checkoutSchema = z.strictObject({
  cart: basket.shape.cart.min(1),
  requestId: z.uuid(),
  basketVersion: basket.shape.version,
});
@ApiTags('Commerce')
@ApiBearerAuth()
@Controller()
export class Commerce {
  constructor(
    private db: Storage,
    private auth: Identity,
  ) {}
  @Get('admin/summary') async summary(@Headers('authorization') h: string) {
    await this.auth.require(h, true);
    await this.db.baskets.recoverAll();
    const [products, orders] = await Promise.all([
      this.db.catalog(),
      this.db.orders.list(),
    ]);
    const active = orders.filter((o) => o.status === 'placed');
    return {
      products: products.length,
      classified: products.filter(
        (p) => p.attributes.length && p.related.length,
      ).length,
      active: active.length,
      totalCents: active.reduce((sum, o) => sum + o.totalCents, 0),
    };
  }
  @ApiOkResponse({ schema: openapi(basketSnapshot) })
  @Get('basket/snapshot')
  async snapshot(@Headers('authorization') h: string) {
    const { email } = await this.auth.require(h);
    const { basket: current, receipts } = await this.db.baskets.snapshot(email);
    const { cart, favorites } = current;
    const ids = new Set([...cart.map((item) => item.id), ...favorites]);
    const products = ids.size
      ? (await this.db.products.list()).filter((p) => ids.has(p.id))
      : [];
    return { basket: current, products, receipts };
  }
  @Get('basket/products') async resolve(@Headers('authorization') h: string) {
    return (await this.snapshot(h)).products;
  }
  @ApiOkResponse({ schema: openapi(basket) })
  @Get('basket')
  async get(@Headers('authorization') h: string) {
    const { email } = await this.auth.require(h);
    return this.db.baskets.get(email);
  }
  @ApiConflictResponse({
    description:
      'Stale basket version. Fetch a fresh snapshot before retrying.',
  })
  @ApiOkResponse({ schema: openapi(basket) })
  @ApiBody({ schema: openapi(basketWrite) })
  @Put('basket')
  async sync(@Headers('authorization') h: string, @Body() body: unknown) {
    const { email } = await this.auth.require(h);
    const { merge, ...data } = basketWrite.parse(body);
    if (
      new Set(data.cart.map((i) => i.id)).size !== data.cart.length ||
      new Set(data.favorites).size !== data.favorites.length
    )
      throw new BadRequestException('Duplicate products');
    return this.db.baskets.save(email, data, undefined, merge);
  }
  @Get('orders') async orders(@Headers('authorization') h: string) {
    const { email } = await this.auth.require(h);
    await this.db.baskets.get(email);
    return (await this.db.orders.list({ owner: email }))
      .map((o) => orderSchema.parse(o))
      .sort((a, b) => b.created.localeCompare(a.created));
  }
  @ApiBody({
    schema: openapi(checkoutSchema),
  })
  @ApiConflictResponse({
    description: 'Basket changed or request ID reused with different contents.',
  })
  @Post('orders')
  async checkout(@Headers('authorization') h: string, @Body() body: unknown) {
    const { email } = await this.auth.require(h);
    const { cart, requestId, basketVersion } = checkoutSchema.parse(body);
    if (new Set(cart.map((i) => i.id)).size !== cart.length)
      throw new BadRequestException('Duplicate products');
    const key = orderKey(email, requestId);
    const replay = async () => {
      const prior =
        (await this.db.orders.get(key)) ??
        (await this.db.orders.get(requestId));
      if (!prior) return;
      if (
        prior.owner !== email ||
        prior.basketVersion !== basketVersion ||
        !sameItems(
          { version: basketVersion, cart, favorites: [] },
          { version: basketVersion, cart: prior.items, favorites: [] },
        )
      )
        throw new ConflictException(
          'Request ID already used for a different checkout.',
        );
      return orderSchema.parse(prior);
    };
    // Read before looking up the key so an intervening checkout invalidates this CAS.
    const current = await this.db.baskets.get(email);
    const previous = await replay();
    if (previous) return previous;
    if (
      current.version !== basketVersion ||
      !sameItems(current, { ...current, cart })
    )
      throw new ConflictException(
        'Your basket changed. Review it before ordering.',
      );
    const items = await Promise.all(
      cart.map(async (i) => {
        const p = await this.db.products.get(String(i.id));
        if (!p)
          throw new BadRequestException(
            'Remove unavailable items before checkout',
          );
        return { ...i, title: p.title, unitCents: Math.round(p.price * 100) };
      }),
    );
    const totalCents = items.reduce(
      (sum, i) => sum + i.quantity * i.unitCents,
      0,
    );
    const order = purchase.parse({
      id: requestId,
      owner: email,
      basketVersion,
      created: new Date().toISOString(),
      status: 'placed',
      totalCents,
      items,
    });
    try {
      await this.db.baskets.save(email, { ...current, cart: [] }, order);
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      await this.db.baskets.get(email);
      const committed = await replay();
      if (committed) return committed;
      throw error;
    }
    return orderSchema.parse(order);
  }
  @Put('orders/:id/cancel') async cancel(
    @Headers('authorization') h: string,
    @Param('id') id: string,
  ) {
    const { email } = await this.auth.require(h);
    if (!z.uuid().safeParse(id).success) throw new NotFoundException();
    await this.db.baskets.get(email);
    const key = orderKey(email, id);
    const current = await this.db.orders.get(key);
    const order = current ?? (await this.db.orders.get(id));
    if (order?.owner !== email) throw new NotFoundException();
    return orderSchema.parse(
      await this.db.orders.put(current ? key : id, {
        ...order,
        status: 'cancelled',
      }),
    );
  }
}
