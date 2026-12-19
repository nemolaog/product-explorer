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
import { runtime } from './runtime';
@Module({
  imports: [
    JwtModule.register({ secret: runtime.JWT_SECRET || randomBytes(32) }),
  ],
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
    res.status(status).json({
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
  if (runtime.TRUSTED_PROXY)
    app
      .getHttpAdapter()
      .getInstance()
      .set('trust proxy', runtime.TRUSTED_PROXY);
  const probes = new Set([
    '/api/health',
    '/api/health/live',
    '/api/health/ready',
  ]);
  app.use(
    rateLimit({
      windowMs: 60000,
      limit: 180,
      skip: (req) => probes.has(req.path),
    }),
  );
  app.use(
    ['/api/register', '/api/login'],
    rateLimit({ windowMs: 60000, limit: 15 }),
  );
  const storage = app.get(Storage);
  if (runtime.NODE_ENV === 'production') {
    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (probes.has(req.path)) return next();
      try {
        await storage.assertReady();
      } catch {
        res
          .status(503)
          .json({
            status: 503,
            message: 'Storage unavailable',
            requestId: res.locals.id,
          });
        return;
      }
      next();
    });
  }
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
  await app.listen(runtime.PORT, runtime.HOST);
  return app;
}
if (require.main === module)
  void bootstrap().catch(() => {
    Logger.error(
      'API startup failed. Check configuration and storage availability.',
    );
    process.exit(1);
  });
