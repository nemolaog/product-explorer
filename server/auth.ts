import { runtime } from './runtime';
import {
  Body,
  Controller,
  Post,
  Get,
  Put,
  Headers,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiTags, ApiBody } from '@nestjs/swagger';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { openapi } from './openapi';
import { Storage } from './storage';
import { userSchema } from '../src/types';
const credentials = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(10).max(128),
});
const profile = z.strictObject({ name: z.string().trim().min(2).max(60) });
async function derive(password: string, salt: string) {
  const key = await promisify(scrypt)(password, salt, 64);
  if (!Buffer.isBuffer(key)) throw new Error('Invalid key');
  return key;
}
@Injectable()
export class Identity {
  constructor(
    private db: Storage,
    private jwt: JwtService,
  ) {}
  async require(header: string, admin = false) {
    let email: string;
    try {
      if (!header?.startsWith('Bearer ')) throw new Error();
      email = z
        .email()
        .parse(this.jwt.verify(header.slice(7), { algorithms: ['HS256'] }).sub);
    } catch {
      throw new UnauthorizedException();
    }
    const user = await this.db.users.get(email);
    if (!user) throw new UnauthorizedException();
    if (admin && user.role !== 'admin') throw new ForbiddenException();
    return user;
  }
  issue(user: unknown) {
    const safe = userSchema.parse(user);
    return {
      user: safe,
      token: this.jwt.sign({ sub: safe.email }, { expiresIn: '1h' }),
    };
  }
  async create(body: unknown, role: 'admin' | 'customer') {
    const { email, password, name } = credentials
      .extend(profile.shape)
      .parse(body);
    const salt = randomBytes(16).toString('hex');
    const hash = salt + ':' + (await derive(password, salt)).toString('hex');
    return this.db.users.put(email, { name, email, hash, role }, true);
  }
  async onApplicationBootstrap() {
    const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = runtime;
    if (email && password && !(await this.db.users.get(email.toLowerCase())))
      await this.create({ email, password, name: 'Catalog admin' }, 'admin');
  }
}
@ApiTags('Account')
@Controller()
export class AuthController {
  constructor(
    private db: Storage,
    private auth: Identity,
  ) {}
  @ApiBody({ schema: openapi(credentials.extend(profile.shape)) })
  @Post('register')
  async register(@Body() body: unknown) {
    return this.auth.issue(await this.auth.create(body, 'customer'));
  }
  @ApiBody({ schema: openapi(credentials) })
  @Post('login')
  async login(@Body() body: unknown) {
    const { email, password } = credentials.parse(body);
    const user = await this.db.users.get(email);
    const [salt, expected] = user?.hash.split(':') ?? ['missing', ''];
    const actual = await derive(password, salt);
    if (!user || !timingSafeEqual(actual, Buffer.from(expected, 'hex')))
      throw new UnauthorizedException('Invalid email or password');
    return this.auth.issue(user);
  }
  @ApiBearerAuth() @Get('me') async me(@Headers('authorization') h: string) {
    return userSchema.parse(await this.auth.require(h));
  }
  @ApiBearerAuth()
  @ApiBody({ schema: openapi(profile) })
  @Put('me')
  async update(@Headers('authorization') h: string, @Body() body: unknown) {
    const user = await this.auth.require(h);
    return userSchema.parse(
      await this.db.users.put(user.email, { ...user, ...profile.parse(body) }),
    );
  }
}
