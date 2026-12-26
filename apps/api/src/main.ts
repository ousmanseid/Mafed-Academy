import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { clientIpMiddleware } from './config/client-ip.js';
import { PrismaService } from './database/prisma.service.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    // Raw request bytes are kept for gateway webhook signature checks (Chapa HMAC).
    rawBody: true,
  });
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
  const allowedOrigins = (config.get<string>('CORS_ALLOWED_ORIGINS')?.split(',') || [])
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-CSRF-Token',
      'X-Idempotency-Key',
      'X-Child-Student-Id',
    ],
  });

  // Client IP for rate limiting and audit: honour X-Forwarded-For only from trusted proxy hops
  // (Next.js server, Nginx/Caddy). Without this every browser request appears to come from the web
  // server, so all users would share one rate-limit bucket.
  const trustProxy = String(config.get<string>('TRUST_PROXY') ?? 'loopback, linklocal, uniquelocal').trim();
  app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy === 'false' ? false : trustProxy);
  app.use(clientIpMiddleware);

  const prisma = app.get(PrismaService);
  app.use((req: { path: string }, _res: unknown, next: () => void) => {
    // Health probes run around the clock and must not keep the database awake.
    if (!req.path.includes('/health')) prisma.keepWarm();
    next();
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
