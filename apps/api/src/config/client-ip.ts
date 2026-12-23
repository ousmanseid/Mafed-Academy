import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';

/**
 * The address in its normal written form, or null when the value is not an IP address (a port, an id, "unknown", a
 * truncated value). IPv4 clients of a dual-stack socket arrive as "::ffff:192.0.2.1" and are returned as IPv4.
 */
export function normalizeIp(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let ip = value.trim().toLowerCase();
  const withPort = /^\[([^\]]+)\](?::\d+)?$/.exec(ip) ?? /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(ip);
  if (withPort) ip = withPort[1]!;
  ip = ip.replace(/%.*$/, ''); // interface name of a link-local address
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version !== 6) return null;
  const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);
  if (!mapped) return canonical;
  const high = parseInt(mapped[1]!, 16);
  const low = parseInt(mapped[2]!, 16);
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
}

/**
 * Express has already resolved `req.ip` through its "trust proxy" setting: X-Forwarded-For counts only when it comes
 * from a trusted proxy. This gives every handler that address in one written form, or undefined when there is none.
 */
export function clientIpMiddleware(req: Request, _res: Response, next: NextFunction): void {
  Object.defineProperty(req, 'ip', { value: normalizeIp(req.ip) ?? undefined, configurable: true, enumerable: true });
  next();
}
