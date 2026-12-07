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

/** The account an auth request is about (login identifier, username or email), normalised. */
export function authIdentifierOf(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const raw = [b.identifier, b.username, b.email].find((v) => typeof v === 'string' && v.trim().length > 0);
  return typeof raw === 'string' ? raw.trim().toLowerCase().slice(0, 200) : null;
}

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

    // req.ip already resolves X-Forwarded-For through Express "trust proxy" (TRUST_PROXY); a raw
    // client-supplied X-Forwarded-For is never read here, so it cannot be used to dodge limits.
    const ip = req.ip || req.socket?.remoteAddress || '127.0.0.1';

    const isAuthEndpoint = this.reflector.getAllAndOverride<boolean>(IS_AUTH_RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const windowSeconds = this.rateLimiter.windowSeconds;
    let result;
    if (!isAuthEndpoint) {
      result = this.rateLimiter.checkLimit(`global:${ip}`, this.rateLimiter.globalMax, windowSeconds);
    } else {
      const identifier = authIdentifierOf(req.body);
      if (identifier) {
        // Per account from one address: tight (RATE_LIMIT_AUTH_MAX). Per address: a school-sized
        // cap (RATE_LIMIT_AUTH_IP_MAX) so many people behind one NAT can sign in at the same time.
        const perIp = this.rateLimiter.checkLimit(`auth-ip:${ip}`, this.rateLimiter.authIpMax, windowSeconds);
        result = perIp.isAllowed
          ? this.rateLimiter.checkLimit(`auth:${ip}:${identifier}`, this.rateLimiter.authMax, windowSeconds)
          : perIp;
      } else {
        result = this.rateLimiter.checkLimit(`auth:${ip}`, this.rateLimiter.authMax, windowSeconds);
      }
    }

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
