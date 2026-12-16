import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });

  const configService = app.get(ConfigService);
  const apiPrefix = configService.get<string>('app.apiPrefix', 'api/v1');
  const port = configService.get<number>('app.port', 3000);
  const nodeEnv = configService.get<string>('app.env', 'development');
  const appName = configService.get<string>('app.appName', 'FreshCareer-Backend');

  const httpAdapter = app.getHttpAdapter();
  if (httpAdapter.getType() === 'express') {
    const expressInstance = httpAdapter.getInstance();
    expressInstance.disable('x-powered-by');
    expressInstance.set('trust proxy', 1);
    expressInstance.use((_req: Request, res: Response, next: NextFunction): void => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
      next();
    });
  }

  const corsOriginsRaw = process.env.CORS_ORIGINS;
  const parsedOrigins = corsOriginsRaw
    ? corsOriginsRaw
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0)
    : [];

  // CORS security configuration
  app.enableCors({
    origin: parsedOrigins.length > 0 ? parsedOrigins : nodeEnv !== 'production',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-trace-id',
      'x-correlation-id',
      'x-webhook-signature',
    ],
  });

  // Set Global Prefix (e.g. api/v1)
  app.setGlobalPrefix(apiPrefix);

  // Global Enterprise Pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Global Enterprise Interceptors & Filters
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  // Graceful Shutdown Hooks
  app.enableShutdownHooks();

  // Bind to 0.0.0.0 for Docker container compatibility
  await app.listen(port, '0.0.0.0');
  logger.log(
    `🚀 ${appName} successfully running in [${nodeEnv.toUpperCase()}] mode at http://localhost:${port}/${apiPrefix}`,
  );
}

// Handled bootstrap promise with explicit process failure code
bootstrap().catch((err: unknown) => {
  const logger = new Logger('Bootstrap');
  logger.error(
    'CRITICAL: Application bootstrap failed to initialize',
    err instanceof Error ? err.stack : String(err),
  );
  process.exit(1);
});
