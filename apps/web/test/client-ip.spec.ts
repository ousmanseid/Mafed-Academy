import { afterEach, describe, expect, it, vi } from 'vitest';
import { forwardedClientIp } from '../src/lib/server/client-ip';
import { ipText } from '../src/lib/ip-display';

describe('forwardedClientIp', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('believes only the entry our own proxy added', () => {
    expect(forwardedClientIp('196.188.1.20')).toBe('196.188.1.20');
    expect(forwardedClientIp('1.1.1.1, 196.188.1.20')).toBe('196.188.1.20');
    vi.stubEnv('WEB_TRUSTED_PROXY_HOPS', '2');
    expect(forwardedClientIp('1.1.1.1, 196.188.1.20, 10.0.0.5')).toBe('196.188.1.20');
  });

  it('passes on nothing when the value is not an address', () => {
    for (const value of [null, '', '12345', 'unknown', '1.1.1.1, junk']) expect(forwardedClientIp(value)).toBeNull();
  });
});

describe('ipText', () => {
  it('shows addresses and explains local ones', () => {
    expect(ipText('196.188.1.20')).toBe('196.188.1.20');
    expect(ipText('2001:db8::7')).toBe('2001:db8::7');
    expect(ipText('::ffff:192.168.1.4')).toBe('192.168.1.4 (local network)');
    expect(ipText('::1')).toBe('::1 (the server computer itself)');
  });

  it('says so when no address was recorded', () => {
    for (const value of [null, undefined, '', '1', '51422', 'local', '999.1.1.1']) expect(ipText(value)).toBe('Not available');
  });
});
