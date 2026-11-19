import { Injectable, type NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response, NextFunction } from 'express';

/**
 * Enterprise Security Response Headers Middleware
 * Source Authority: SC-10, SC-22, TC-095
 *
 * Enforces:
 * - Content-Security-Policy (CSP) restricting scripts, objects, frame-ancestors
 * - Strict-Transport-Security (HSTS) with 2-year duration and preload
 * - X-Frame-Options: DENY (anti-clickjacking)
 * - X-Content-Type-Options: nosniff (anti-MIME sniffing)
 * - Referrer-Policy: strict-origin-when-cross-origin
 * - Permissions-Policy disabling unused browser hardware APIs
 * - Cache-Control: no-store for confidential API responses
 */
@Injectable()
export class SecurityHeadersMiddleware implements NestMiddleware {
  private readonly isProduction: boolean;

  constructor(config: ConfigService) {
    this.isProduction = config.get<string>('NODE_ENV') === 'production';
  }

  use(req: Request, res: Response, next: NextFunction): void {
    // Anti-Clickjacking (SC-10)
    res.setHeader('X-Frame-Options', 'DENY');

    // Anti-MIME Sniffing (SC-22)
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // Referrer Policy
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    // Hardware Permissions Policy
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    // Cache Control for API (prevent sensitive client caching)
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    // Content Security Policy (TC-095)
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none';",
    );

    // HSTS in production or TLS requests (TC-095)
    if (this.isProduction || req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    }

    next();
  }
}
