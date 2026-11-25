import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.useBodyParser('json', { limit: '20mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '20mb' });
  const config = app.get(ConfigService);

  // Security Headers (SC-10, TC-095)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Cookie Parser with Signing Secret (SC-09, SC-11)
  const cookieSigningSecret = config.get<string>('COOKIE_SIGNING_SECRET');
  app.use(cookieParser(cookieSigningSecret));

  // CORS (SC-10)
  const allowedOrigins = config.get<string>('CORS_ALLOWED_ORIGINS')?.split(',') || [];
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Idempotency-Key'],
  });

  // Global Prefix for API endpoints
  app.setGlobalPrefix('api/v1');

  // Graceful Shutdown Hooks
  app.enableShutdownHooks();

  const port = config.get<number>('PORT', 4000);
  await app.listen(port);
  console.log(`MAFED Academy SMIS API running on port ${port} (Environment: ${config.get('NODE_ENV')})`);
}

bootstrap().catch((err) => {
  console.error('Fatal error during SMIS API bootstrap:', err);
  process.exit(1);
});
