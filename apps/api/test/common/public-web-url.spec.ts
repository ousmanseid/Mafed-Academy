import { describe, expect, it } from 'vitest';
import { isLoopbackUrl, resolvePublicWebBaseUrl } from '../../src/common/public-web-url.js';

describe('resolvePublicWebBaseUrl (links in outgoing email)', () => {
  it('prefers PUBLIC_WEB_BASE_URL over WEB_BASE_URL and strips trailing slashes', () => {
    const r = resolvePublicWebBaseUrl({ PUBLIC_WEB_BASE_URL: 'https://portal.mafed.edu.et/', WEB_BASE_URL: 'http://localhost:3000' });
    expect(r).toEqual({ url: 'https://portal.mafed.edu.et', isLoopback: false, source: 'PUBLIC_WEB_BASE_URL' });
  });

  it('falls back to WEB_BASE_URL, then the localhost default, and flags loopback hosts', () => {
    expect(resolvePublicWebBaseUrl({ WEB_BASE_URL: 'http://192.168.1.4:3000' })).toMatchObject({ isLoopback: false, source: 'WEB_BASE_URL' });
    expect(resolvePublicWebBaseUrl({})).toEqual({ url: 'http://localhost:3000', isLoopback: true, source: 'default' });
  });

  it.each([
    ['http://localhost:3000', true],
    ['http://127.0.0.1:3000', true],
    ['http://[::1]:3000', true],
    ['http://0.0.0.0:3000', true],
    ['http://app.localhost:3000', true],
    ['http://192.168.1.4:3000', false],
    ['https://mafed.edu.et', false],
    ['not a url', true],
  ])('isLoopbackUrl(%s) = %s', (url, expected) => {
    expect(isLoopbackUrl(url)).toBe(expected);
  });
});
