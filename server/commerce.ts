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
import { ApiBearerAuth, ApiTags, ApiBody } from '@nestjs/swagger';
import { z } from 'zod';
import { openapi } from './openapi';
import { Storage } from './storage';
import { Identity } from './auth';
import { basket, orderSchema } from '../src/types';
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
  @Get('basket/products') async resolve(@Headers('authorization') h: string) {
    const { cart, favorites } = await this.get(h);
    const ids = new Set([...cart.map((item) => item.id), ...favorites]);
    return (await this.db.catalog()).filter((p) => ids.has(p.id));
  }
  @Get('basket') async get(@Headers('authorization') h: string) {
    const { email } = await this.auth.require(h);
    return (await this.db.baskets.get(email)) ?? { cart: [], favorites: [] };
  }
  @ApiBody({ schema: openapi(basket) })
  @Put('basket')
  async sync(@Headers('authorization') h: string, @Body() body: unknown) {
    const { email } = await this.auth.require(h);
    const data = basket.parse(body);
    if (
      new Set(data.cart.map((i) => i.id)).size !== data.cart.length ||
      new Set(data.favorites).size !== data.favorites.length
    )
      throw new BadRequestException('Duplicate products');
    return this.db.baskets.put(email, data);
  }
  @Get('orders') async orders(@Headers('authorization') h: string) {
    const { email } = await this.auth.require(h);
    return (await this.db.orders.list({ owner: email }))
      .map((o) => orderSchema.parse(o))
      .sort((a, b) => b.created.localeCompare(a.created));
  }
  @ApiBody({
    schema: openapi(
      z.strictObject({ cart: basket.shape.cart.min(1), requestId: z.uuid() }),
    ),
  })
  @Post('orders')
  async checkout(@Headers('authorization') h: string, @Body() body: unknown) {
    const { email } = await this.auth.require(h);
    const { cart, requestId } = z
      .strictObject({ cart: basket.shape.cart.min(1), requestId: z.uuid() })
      .parse(body);
    const previous = await this.db.orders.get(requestId);
    if (previous) {
      if (previous.owner !== email) throw new ConflictException();
      return orderSchema.parse(previous);
    }
    if (new Set(cart.map((i) => i.id)).size !== cart.length)
      throw new BadRequestException('Duplicate products');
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
    return orderSchema.parse(
      await this.db.orders.put(
        requestId,
        {
          id: requestId,
          created: new Date().toISOString(),
          owner: email,
          status: 'placed',
          totalCents,
          items,
        },
        true,
      ),
    );
  }
  @Put('orders/:id/cancel') async cancel(
    @Headers('authorization') h: string,
    @Param('id') id: string,
  ) {
    const { email } = await this.auth.require(h),
      order = await this.db.orders.get(id);
    if (order?.owner !== email) throw new NotFoundException();
    return orderSchema.parse(
      await this.db.orders.put(id, { ...order, status: 'cancelled' }),
    );
  }
}
