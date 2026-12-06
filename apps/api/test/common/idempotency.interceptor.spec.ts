import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import { IdempotencyInterceptor, IDEMPOTENCY_HEADER } from '../../src/common/interceptors/idempotency.interceptor.js';
import { SmisDomainError } from '@mafed/shared';

describe('IdempotencyInterceptor (PR-03, TC-082)', () => {
  let interceptor: IdempotencyInterceptor;

  beforeEach(() => {
    interceptor = new IdempotencyInterceptor();
  });

  const createMockContext = (options: {
    method: string;
    idempotencyKey?: string;
    userId?: string;
  }): { ctx: ExecutionContext; setHeaderMock: ReturnType<typeof vi.fn>; statusMock: ReturnType<typeof vi.fn> } => {
    const headers: Record<string, string> = {};
    if (options.idempotencyKey) {
      headers[IDEMPOTENCY_HEADER] = options.idempotencyKey;
    }

    const setHeaderMock = vi.fn();
    const statusMock = vi.fn();

    const req = {
      method: options.method,
      headers,
      ip: '127.0.0.1',
      userSession: options.userId ? { userId: options.userId } : undefined,
    };

    const res = {
      statusCode: 201,
      setHeader: setHeaderMock,
      status: statusMock,
    };

    const ctx = {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as unknown as ExecutionContext;

    return { ctx, setHeaderMock, statusMock };
  };

  it('passes non-mutating GET requests directly through', () => {
    const { ctx } = createMockContext({ method: 'GET', idempotencyKey: 'key_123' });
    const handler: CallHandler = { handle: vi.fn(() => of({ data: 'hello' })) };

    interceptor.intercept(ctx, handler).subscribe((res) => {
      expect(res).toEqual({ data: 'hello' });
      expect(handler.handle).toHaveBeenCalledTimes(1);
    });
  });

  it('executes handler on first call and caches response', () => {
    const { ctx, setHeaderMock } = createMockContext({
      method: 'POST',
      idempotencyKey: 'idemp_key_1',
      userId: 'user_10',
    });

    const handler: CallHandler = {
      handle: vi.fn(() => of({ success: true, applicationId: 'app_100' })),
    };

    interceptor.intercept(ctx, handler).subscribe((res) => {
      expect(res).toEqual({ success: true, applicationId: 'app_100' });
      expect(handler.handle).toHaveBeenCalledTimes(1);
      expect(setHeaderMock).toHaveBeenCalledWith('X-Cache-Lookup', 'MISS');
    });
  });

  it('replays cached response without calling handler on duplicate request', () => {
    const { ctx: firstCtx } = createMockContext({
      method: 'POST',
      idempotencyKey: 'idemp_key_repeat',
      userId: 'user_10',
    });

    const handler: CallHandler = {
      handle: vi.fn(() => of({ receiptNumber: 'REC-2026-001' })),
    };

    // First request
    interceptor.intercept(firstCtx, handler).subscribe();

    // Second request with same idempotency key
    const { ctx: secondCtx, setHeaderMock } = createMockContext({
      method: 'POST',
      idempotencyKey: 'idemp_key_repeat',
      userId: 'user_10',
    });

    const secondHandler: CallHandler = { handle: vi.fn() };

    interceptor.intercept(secondCtx, secondHandler).subscribe((res) => {
      expect(res).toEqual({ receiptNumber: 'REC-2026-001' });
      // Crucial: Downstream handler was NOT called again
      expect(secondHandler.handle).not.toHaveBeenCalled();
      expect(setHeaderMock).toHaveBeenCalledWith('X-Cache-Lookup', 'HIT');
    });
  });

  it('blocks concurrent in-flight requests with same idempotency key (TC-082)', () => {
    const { ctx: firstCtx } = createMockContext({
      method: 'POST',
      idempotencyKey: 'in_flight_key',
      userId: 'user_11',
    });

    // Start in-flight request without completing observable immediately
    interceptor.intercept(firstCtx, { handle: () => of() });

    const { ctx: secondCtx } = createMockContext({
      method: 'POST',
      idempotencyKey: 'in_flight_key',
      userId: 'user_11',
    });

    try {
      interceptor.intercept(secondCtx, { handle: vi.fn() });
      expect.fail('Expected concurrent request error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('IDEMPOTENCY_CONCURRENT_REQUEST');
    }
  });

  it('releases lock when handler throws an error so request can be retried', () => {
    const { ctx: failedCtx } = createMockContext({
      method: 'POST',
      idempotencyKey: 'fail_retry_key',
      userId: 'user_12',
    });

    interceptor.intercept(failedCtx, {
      handle: () => throwError(() => new Error('Simulated upstream failure')),
    }).subscribe({
      error: () => {
        // Now try again with same key; must succeed because failed lock was cleaned up
        const { ctx: retryCtx } = createMockContext({
          method: 'POST',
          idempotencyKey: 'fail_retry_key',
          userId: 'user_12',
        });

        const retryHandler: CallHandler = { handle: vi.fn(() => of({ recovered: true })) };
        interceptor.intercept(retryCtx, retryHandler).subscribe((res) => {
          expect(res).toEqual({ recovered: true });
          expect(retryHandler.handle).toHaveBeenCalledTimes(1);
        });
      },
    });
  });

  it('scopes idempotency cache keys per HTTP endpoint so different endpoints do not collide', () => {
    const reqA = {
      method: 'POST',
      originalUrl: '/api/v1/finance/payments',
      headers: { [IDEMPOTENCY_HEADER]: 'shared_client_key' },
      ip: '127.0.0.1',
      userSession: { userId: 'user_99' },
    };
    const reqB = {
      method: 'POST',
      originalUrl: '/api/v1/admissions/applications',
      headers: { [IDEMPOTENCY_HEADER]: 'shared_client_key' },
      ip: '127.0.0.1',
      userSession: { userId: 'user_99' },
    };
    const res = { statusCode: 201, setHeader: vi.fn(), status: vi.fn() };
    const ctxA = {
      switchToHttp: () => ({ getRequest: () => reqA, getResponse: () => res }),
    } as unknown as ExecutionContext;
    const ctxB = {
      switchToHttp: () => ({ getRequest: () => reqB, getResponse: () => res }),
    } as unknown as ExecutionContext;

    const hA: CallHandler = { handle: vi.fn(() => of({ route: 'A' })) };
    const hB: CallHandler = { handle: vi.fn(() => of({ route: 'B' })) };

    let outA: unknown;
    let outB: unknown;
    interceptor.intercept(ctxA, hA).subscribe((v) => (outA = v));
    interceptor.intercept(ctxB, hB).subscribe((v) => (outB = v));

    expect(outA).toEqual({ route: 'A' });
    expect(outB).toEqual({ route: 'B' });
    expect(hA.handle).toHaveBeenCalledTimes(1);
    expect(hB.handle).toHaveBeenCalledTimes(1);
  });
});
