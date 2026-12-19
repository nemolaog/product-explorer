import {
  Controller,
  Get,
  Body,
  Post,
  Put,
  Delete,
  Param,
  Query,
  Headers,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiBody,
  ApiQuery,
  ApiOkResponse,
} from '@nestjs/swagger';
import { buildSchema, graphql } from 'graphql';
import { z } from 'zod';
import { openapi } from './openapi';
import { Storage } from './storage';
import { Identity } from './auth';
import {
  catalogSchema,
  categoryNames,
  detailSchema,
  productInput,
  reviewSchema,
  sortSchema,
} from '../src/types';
import { filterProducts } from '../src/utils/productFilters';
const query = z.strictObject({
  q: z.string().max(100).default(''),
  category: z.enum(['all', ...categoryNames]).default('all'),
  sort: sortSchema.default('default'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(8),
});
const graph = buildSchema(`
type Attribute {name:String!,value:String!}
type Product {id:ID!,title:String!,category:String!,kind:String!,price:Float!,description:String!,image:String!,attributes:[Attribute!]!,related:[ID!]!}
type Results {items:[Product!]!,total:Int!,page:Int!,pages:Int!}
type Query {products(q:String,category:String,sort:String,page:Int,limit:Int):Results!,product(id:ID!):Product}
`);
@ApiTags('Catalog')
@Controller()
export class Catalog {
  constructor(
    private db: Storage,
    private auth: Identity,
  ) {}
  @Get('health/live') live() {
    return { status: 'ok' };
  }
  @Get(['health', 'health/ready']) health() {
    return this.db.health();
  }
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({
    name: 'category',
    required: false,
    enum: ['all', ...categoryNames],
  })
  @ApiQuery({ name: 'sort', required: false, enum: sortSchema.options })
  @ApiOkResponse({ schema: openapi(catalogSchema) })
  @Get('products')
  async list(@Query() params: unknown) {
    const { q, category, sort, page, limit } = query.parse(params);
    const rows = filterProducts({
      products: await this.db.catalog(),
      searchQuery: q,
      selectedCategory: category,
      sortOption: sort,
    });
    const pages = Math.max(1, Math.ceil(rows.length / limit)),
      current = Math.min(pages, page);
    return {
      items: rows.slice((current - 1) * limit, current * limit),
      page: current,
      pages,
      total: rows.length,
    };
  }
  private async find(key: string) {
    const p = await this.db.products.get(key);
    if (!p) throw new NotFoundException('Product not found');
    return p;
  }
  @ApiOkResponse({ schema: openapi(detailSchema) })
  @Get('products/:id')
  async detail(@Param('id') key: string) {
    const product = await this.find(key);
    const recommendations = (await this.db.catalog())
      .filter(
        (p) =>
          p.id !== product.id &&
          (product.related.includes(p.id) || product.category === p.category),
      )
      .sort(
        (a, b) =>
          Number(product.related.includes(b.id)) -
          Number(product.related.includes(a.id)),
      )
      .slice(0, 4);
    const reviews = (await this.db.reviews.list({ productId: product.id })).map(
      (r) => reviewSchema.parse(r),
    );
    return { product, recommendations, reviews };
  }
  @ApiBody({
    schema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: {
          type: 'string',
          example: '{ products { total items { title } } }',
        },
        variables: { type: 'object' },
      },
    },
  })
  @Post('graphql')
  async graphql(@Body() input: unknown) {
    const { query: source, variables } = z
      .object({
        query: z.string().max(3000),
        variables: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(input);
    return graphql({
      schema: graph,
      source,
      variableValues: variables,
      rootValue: {
        products: (args: unknown) => this.list(args),
        product: ({ id }: { id: string }) => this.db.products.get(id),
      },
    });
  }
  @ApiBearerAuth()
  @ApiBody({ schema: openapi(reviewSchema.omit({ name: true })) })
  @Put('products/:id/review')
  async rate(
    @Param('id') key: string,
    @Headers('authorization') h: string,
    @Body() input: unknown,
  ) {
    const user = await this.auth.require(h),
      product = await this.find(key);
    const data = z
      .strictObject({
        stars: z.int().min(1).max(5),
        text: z.string().trim().min(2).max(500),
      })
      .parse(input);
    await this.db.reviews.put(key + ':' + user.email, {
      ...data,
      owner: user.email,
      productId: product.id,
      name: user.name,
    });
    return this.detail(key);
  }
  private async save(key: string | undefined, body: unknown) {
    const input = productInput.parse(body);
    const current = key ? await this.find(key) : undefined;
    const id = current?.id ?? Date.now();
    for (const target of input.related)
      if (target === id || !(await this.db.products.get(String(target))))
        throw new BadRequestException('Invalid relationship');
    const product = await this.db.products.put(
      String(id),
      { ...input, id, rating: current?.rating ?? { rate: 0, count: 0 } },
      !key,
    );
    await this.db.invalidate();
    return product;
  }
  @ApiBearerAuth()
  @ApiBody({ schema: openapi(productInput) })
  @Post('products')
  async create(@Headers('authorization') h: string, @Body() body: unknown) {
    await this.auth.require(h, true);
    return this.save(undefined, body);
  }
  @ApiBearerAuth()
  @ApiBody({ schema: openapi(productInput) })
  @Put('products/:id')
  async update(
    @Param('id') key: string,
    @Headers('authorization') h: string,
    @Body() body: unknown,
  ) {
    await this.auth.require(h, true);
    return this.save(key, body);
  }
  @ApiBearerAuth() @Delete('products/:id') async remove(
    @Param('id') key: string,
    @Headers('authorization') h: string,
  ) {
    await this.auth.require(h, true);
    const p = await this.find(key);
    for (const row of await this.db.products.list())
      if (row.related.includes(p.id))
        await this.db.products.put(String(row.id), {
          ...row,
          related: row.related.filter((id) => id !== p.id),
        });
    await this.db.products.delete(key);
    await this.db.invalidate();
    return { id: p.id };
  }
}
