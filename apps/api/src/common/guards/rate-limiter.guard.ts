import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { Errors } from '@mafed/shared';
import { RateLimiterService } from './rate-limiter.service.js';

export const IS_AUTH_RATE_LIMIT_KEY = 'isAuthRateLimit';
export const AuthRateLimit = () => SetMetadata(IS_AUTH_RATE_LIMIT_KEY, true);

/**
 * Rate Limiter Guard (SC-02, TC-083)
 */
@Injectable()
export class RateLimiterGuard implements CanActivate {
  constructor(
    private readonly rateLimiter: RateLimiterService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();

    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      '127.0.0.1';

    const isAuthEndpoint = this.reflector.getAllAndOverride<boolean>(IS_AUTH_RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const limit = isAuthEndpoint ? 5 : 100;
    const windowSeconds = 60;
    const key = `${isAuthEndpoint ? 'auth' : 'global'}:${ip}`;

    const result = this.rateLimiter.checkLimit(key, limit, windowSeconds);

    res.setHeader('X-RateLimit-Limit', result.limit.toString());
    res.setHeader('X-RateLimit-Remaining', result.remaining.toString());
    res.setHeader('X-RateLimit-Reset', result.resetSeconds.toString());

    if (!result.isAllowed) {
      res.setHeader('Retry-After', result.resetSeconds.toString());
      throw Errors.rateLimitExceeded(result.resetSeconds);
    }

    return true;
  }
}
