import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { ApiErrorCode, SmisDomainError } from '@mafed/shared';
import { CsrfMiddleware, CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '../../src/common/middleware/csrf.middleware.js';

describe('CsrfMiddleware Double-Submit Cookie (SC-10, TC-084)', () => {
  let middleware: CsrfMiddleware;
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'NODE_ENV') return 'production';
        return undefined;
      }),
    } as unknown as ConfigService;

    middleware = new CsrfMiddleware(mockConfig);
  });

  const createReqRes = (options: {
    method: string;
    url?: string;
    cookie?: string;
    header?: string;
  }) => {
    const cookies: Record<string, string> = {};
    if (options.cookie) cookies[CSRF_COOKIE_NAME] = options.cookie;

    const headers: Record<string, string> = {};
    if (options.header) headers[CSRF_HEADER_NAME] = options.header;

    const cookieMock = vi.fn();

    const req = {
      method: options.method,
      originalUrl: options.url || '/api/v1/admissions/applications',
      cookies,
      headers,
    } as unknown as Request;

    const res = {
      cookie: cookieMock,
    } as unknown as Response;

    const next = vi.fn();

    return { req, res, next, cookieMock };
  };

  it('allows safe GET request and issues CSRF cookie if absent', () => {
    const { req, res, next, cookieMock } = createReqRes({ method: 'GET' });

    middleware.use(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(cookieMock).toHaveBeenCalledWith(
      CSRF_COOKIE_NAME,
      expect.any(String),
      expect.objectContaining({ httpOnly: false, sameSite: 'strict', secure: true }),
    );
  });

  it('allows mutating POST request when header matches CSRF cookie', () => {
    const token = '11223344556677889900aabbccddeeff';
    const { req, res, next } = createReqRes({
      method: 'POST',
      cookie: token,
      header: token,
    });

    middleware.use(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('blocks mutating POST request when CSRF header is missing (TC-084)', () => {
    const token = '11223344556677889900aabbccddeeff';
    const { req, res, next } = createReqRes({
      method: 'POST',
      cookie: token,
      // missing header
    });

    try {
      middleware.use(req, res, next);
      expect.fail('Expected CSRF exception');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).code).toBe(ApiErrorCode.ERR_03);
      expect((err as SmisDomainError).subCode).toBe('CSRF_MISSING');
      expect(next).not.toHaveBeenCalled();
    }
  });

  it('blocks mutating POST request when CSRF header does not match cookie', () => {
    const { req, res, next } = createReqRes({
      method: 'POST',
      cookie: 'cookie_token_value_12345678901234',
      header: 'tampered_token_value_123456789012',
    });

    try {
      middleware.use(req, res, next);
      expect.fail('Expected CSRF exception');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).code).toBe(ApiErrorCode.ERR_03);
      expect((err as SmisDomainError).subCode).toBe('CSRF_MISMATCH');
    }
  });

  it('exempts webhook routes from CSRF verification', () => {
    const { req, res, next } = createReqRes({
      method: 'POST',
      url: '/api/v1/finance/webhooks/telebirr',
      // no header or cookie provided
    });

    middleware.use(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('exempts token-authenticated public employment contract respond routes from cookie CSRF', () => {
    for (const url of [
      '/api/v1/public/vacancies/contract/respond',
      '/api/v1/public/vacancies/track/offer-response?source=email',
    ]) {
      const { req, res, next } = createReqRes({
        method: 'POST',
        url,
        // no cookie or CSRF header when candidate submits from an email link
      });

      middleware.use(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });
});
