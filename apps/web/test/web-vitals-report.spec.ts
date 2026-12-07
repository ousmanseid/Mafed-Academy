import { describe, expect, it, vi } from 'vitest';
import {
  buildPayload,
  createMetricDeduper,
  pageForMetric,
  sendMetric,
  shouldReport,
  WEB_VITALS_ENDPOINT,
} from '../src/lib/web-vitals-report';

describe('real-user web vitals reporting', () => {
  it('reports only known metrics with valid values, honouring the sample rate', () => {
    expect(shouldReport({ name: 'LCP', value: 1200 }, 1)).toBe(true);
    expect(shouldReport({ name: 'Next.js-route-change-to-render', value: 80 }, 1)).toBe(true);
    expect(shouldReport({ name: 'custom-secret', value: 1 }, 1)).toBe(false);
    expect(shouldReport({ name: 'LCP', value: Number.NaN }, 1)).toBe(false);
    expect(shouldReport({ name: 'LCP', value: 1200 }, 0.1, () => 0.5)).toBe(false);
    expect(shouldReport({ name: 'LCP', value: 1200 }, 0.1, () => 0.05)).toBe(true);
  });

  it('payload has only name, value and path (no query string)', () => {
    const body = JSON.parse(buildPayload({ name: 'LCP', value: 1234.56789 }, '/admissions/status?code=APP-2026-0042#x'));
    expect(body).toEqual({ name: 'LCP', value: 1234.568, page: '/admissions/status' });
  });

  it('sends with keepalive and never throws', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    sendMetric({ name: 'FCP', value: 300 }, '/student', fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).toHaveBeenCalledWith(WEB_VITALS_ENDPOINT, expect.objectContaining({ method: 'POST', keepalive: true }));
    const failing = vi.fn(() => {
      throw new Error('offline');
    });
    expect(() => sendMetric({ name: 'FCP', value: 1 }, '/', failing as unknown as typeof fetch)).not.toThrow();
  });

  // Regression (real-browser run, 15 actors): the same FCP/TTFB were re-sent on every client-side
  // navigation and the login page's LCP was recorded against the dashboards visited afterwards.
  it('reports each metric instance once', () => {
    const first = createMetricDeduper();
    expect(first({ name: 'FCP', value: 416, id: 'v4-1' })).toBe(true);
    expect(first({ name: 'FCP', value: 416, id: 'v4-1' })).toBe(false);
    expect(first({ name: 'FCP', value: 416, id: 'v4-7' })).toBe(false); // replay to a new registration
    expect(first({ name: 'LCP', value: 900, id: 'v4-2' })).toBe(true);
    expect(first({ name: 'Next.js-route-change-to-render', value: 80, id: 'a' })).toBe(true);
    expect(first({ name: 'Next.js-route-change-to-render', value: 95, id: 'b' })).toBe(true); // a later navigation
    expect(first({ name: 'Next.js-render', value: 5 })).toBe(true);
  });

  it('attributes page-load metrics to the loaded page, route timings to the current page', () => {
    expect(pageForMetric('LCP', '/login', '/it-support/tickets')).toBe('/login');
    expect(pageForMetric('TTFB', '/login', '/it-support')).toBe('/login');
    expect(pageForMetric('Next.js-route-change-to-render', '/login', '/it-support')).toBe('/it-support');
  });
});
