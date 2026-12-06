import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { SecurityHeadersMiddleware } from '../../src/common/middleware/security-headers.middleware.js';

describe('SecurityHeadersMiddleware (SC-10, SC-22, TC-095)', () => {
  let middleware: SecurityHeadersMiddleware;
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'NODE_ENV') return 'production';
        return undefined;
      }),
    } as unknown as ConfigService;

    middleware = new SecurityHeadersMiddleware(mockConfig);
  });

  it('sets all mandatory security and anti-tampering headers on response', () => {
    const headers: Record<string, string> = {};
    const req = {
      secure: true,
      headers: {},
    } as unknown as Request;

    const res = {
      setHeader: (name: string, val: string) => {
        headers[name] = val;
      },
    } as unknown as Response;

    const next = vi.fn();

    middleware.use(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['Permissions-Policy']).toContain('camera=()');
    expect(headers['Cache-Control']).toContain('no-store');
    expect(headers['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    expect(headers['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains; preload');
  });

  it('omits Strict-Transport-Security on non-TLS non-production requests', () => {
    const devConfig = {
      get: vi.fn((key: string) => (key === 'NODE_ENV' ? 'development' : undefined)),
    } as unknown as ConfigService;
    const devMiddleware = new SecurityHeadersMiddleware(devConfig);
    const headers: Record<string, string> = {};
    const req = { secure: false, headers: {} } as unknown as Request;
    const res = {
      setHeader: (name: string, val: string) => {
        headers[name] = val;
      },
    } as unknown as Response;
    const next = vi.fn();

    devMiddleware.use(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Strict-Transport-Security']).toBeUndefined();
  });
});
