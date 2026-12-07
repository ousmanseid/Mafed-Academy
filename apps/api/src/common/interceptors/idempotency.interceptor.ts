import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { Request, Response } from 'express';
import { Errors } from '@mafed/shared';

export const IDEMPOTENCY_HEADER = 'x-idempotency-key';

interface CachedResponse {
  status: number;
  body: unknown;
  inFlight?: boolean;
  createdAt: number;
}

/**
 * Enterprise Idempotency Interceptor
 * Source Authority: PR-03, TC-082
 *
 * Guarantees that retried mutations (admissions submissions, payment gateway callbacks, fee allocations)
 * do not execute duplicate side-effects.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly store = new Map<string, CachedResponse>();
  private readonly ttlMs = 24 * 60 * 60 * 1000; // 24 hours (TC-082)

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { userSession?: { userId: string } }>();
    const res = context.switchToHttp().getResponse<Response>();

    const idempotencyKey = req.headers[IDEMPOTENCY_HEADER] as string;

    // Only apply to state-modifying HTTP methods with an idempotency key
    if (!idempotencyKey || !['POST', 'PUT', 'PATCH'].includes(req.method)) {
      return next.handle();
    }

    const callerId = req.userSession?.userId || req.ip || 'anonymous';
    const endpoint = req.originalUrl || req.url || req.path || '';
    const storeKey = `idempotency:${callerId}:${req.method}:${endpoint}:${idempotencyKey.trim()}`;
    const now = Date.now();

    if (this.store.size > 2000) {
      for (const [k, v] of this.store.entries()) {
        if (now - v.createdAt > this.ttlMs) {
          this.store.delete(k);
        }
      }
    }

    const cached = this.store.get(storeKey);

    if (cached) {
      // Check TTL
      if (now - cached.createdAt > this.ttlMs) {
        this.store.delete(storeKey);
      } else if (cached.inFlight) {
        // Concurrent collision (TC-082)
        throw Errors.illegalState(
          'A request with this idempotency key is currently in flight. Please retry shortly.',
          'IDEMPOTENCY_CONCURRENT_REQUEST',
        );
      } else {
        // Replay cached response without re-executing downstream handlers
        res.setHeader('X-Cache-Lookup', 'HIT');
        res.status(cached.status);
        return of(cached.body);
      }
    }

    // Mark as in-flight
    this.store.set(storeKey, {
      status: 200,
      body: null,
      inFlight: true,
      createdAt: now,
    });

    return next.handle().pipe(
      tap({
        next: (responseBody) => {
          this.store.set(storeKey, {
            status: res.statusCode || 200,
            body: responseBody,
            inFlight: false,
            createdAt: now,
          });
          res.setHeader('X-Cache-Lookup', 'MISS');
        },
        error: () => {
          // On error, release in-flight lock so caller can safely retry
          this.store.delete(storeKey);
        },
      }),
    );
  }
}
