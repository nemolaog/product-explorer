import 'reflect-metadata';
import {
  Module,
  Logger,
  ConsoleLogger,
  Catch,
  ArgumentsHost,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { randomBytes, randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { Request, Response, NextFunction } from 'express';
import { Storage } from './storage';
import { Identity, AuthController } from './auth';
import { Catalog } from './catalog';
import { Commerce } from './commerce';
const secret = process.env.JWT_SECRET;
if (
  (secret !== undefined && secret.length > 0 && secret.length < 32) ||
  (!secret && process.env.NODE_ENV === 'production')
)
  throw new Error('Configure JWT_SECRET with 32+ random characters');
@Module({
  imports: [JwtModule.register({ secret: secret || randomBytes(32) })],
  controllers: [Catalog, Commerce, AuthController],
  providers: [Storage, Identity],
})
class AppModule {}
@Catch()
class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : error instanceof ZodError
          ? 400
          : 500;
    if (status >= 500)
      Logger.error({
        requestId: res.locals.id,
        kind: error instanceof Error ? error.name : 'unknown',
      });
    res
      .status(status)
      .json({
        status,
        message:
          error instanceof ZodError
            ? 'Invalid input: ' +
              error.issues.map((i) => i.path.join('.')).join(', ')
            : error instanceof HttpException
              ? error.message
              : 'Internal error',
        requestId: res.locals.id,
      });
  }
}
export async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new ConsoleLogger({ json: true }),
  });
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.locals.id = randomUUID();
    res.setHeader('X-Request-Id', res.locals.id);
    res.on('finish', () =>
      Logger.log({
        requestId: res.locals.id,
        path: req.path,
        method: req.method,
        status: res.statusCode,
        ms: Date.now() - start,
      }),
    );
    next();
  });
  app.use(rateLimit({ windowMs: 60000, limit: 180 }));
  app.use(
    ['/api/register', '/api/login'],
    rateLimit({ windowMs: 60000, limit: 15 }),
  );
  app.useGlobalFilters(new Errors());
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Product Explorer')
      .setVersion('1')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('api/docs', app, document);
  app.enableShutdownHooks();
  await app.listen(
    Number(process.env.PORT ?? 3000),
    process.env.HOST ?? '127.0.0.1',
  );
  return app;
}
if (require.main === module) void bootstrap();
