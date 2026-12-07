import { Injectable, type NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response, NextFunction } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Errors } from '@mafed/shared';

export const CSRF_COOKIE_NAME = 'XSRF-TOKEN';
export const CSRF_HEADER_NAME = 'x-csrf-token';

/**
 * Enterprise Double-Submit Cookie CSRF Protection Middleware
 * Source Authority: SC-10, TC-084
 *
 * Safe methods: GET, HEAD, OPTIONS (issue/refresh token)
 * State-changing methods: POST, PUT, PATCH, DELETE (require matching header)
 * Exemptions: Webhook endpoints (validated via HMAC)
 */
@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  private readonly isProduction: boolean;

  constructor(config: ConfigService) {
    this.isProduction = config.get<string>('NODE_ENV') === 'production';
  }

  use(req: Request, res: Response, next: NextFunction): void {
    const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
    const isWebhook = req.originalUrl?.includes('/webhooks/');
    const normalizedPath = (req.originalUrl ?? '').split('?')[0] ?? '';
    // Contract accept/decline endpoints are @Public() links opened from candidate email clients
    // and authenticate strictly via the unguessable 256-bit single-use token in the JSON body.
    const isTokenAuthenticatedContractResponse =
      req.method === 'POST' &&
      (normalizedPath.endsWith('/public/vacancies/contract/respond') ||
        normalizedPath.endsWith('/public/vacancies/track/offer-response'));

    // Ensure CSRF cookie exists
    let existingCookie = req.cookies?.[CSRF_COOKIE_NAME];
    if (!existingCookie) {
      existingCookie = randomBytes(24).toString('hex');
      res.cookie(CSRF_COOKIE_NAME, existingCookie, {
        httpOnly: false, // Frontend reads and passes back in header
        secure: this.isProduction,
        sameSite: 'strict',
        path: '/',
      });
    }
    (req as Request & { csrfToken?: string }).csrfToken = existingCookie;

    // Safe methods, webhooks, or token-authenticated public contract responses pass through
    if (safeMethods.includes(req.method) || isWebhook || isTokenAuthenticatedContractResponse) {
      return next();
    }

    // For state-changing operations, verify token header against cookie
    const tokenFromHeader = req.headers[CSRF_HEADER_NAME] as string;

    if (!tokenFromHeader || !existingCookie) {
      throw Errors.forbidden('CSRF validation failed. Missing CSRF token (TC-084).', 'CSRF_MISSING');
    }

    const headerBuf = Buffer.from(tokenFromHeader);
    const cookieBuf = Buffer.from(existingCookie);

    if (headerBuf.length !== cookieBuf.length || !timingSafeEqual(headerBuf, cookieBuf)) {
      throw Errors.forbidden('CSRF validation failed. Invalid CSRF token (TC-084).', 'CSRF_MISMATCH');
    }

    next();
  }
}
