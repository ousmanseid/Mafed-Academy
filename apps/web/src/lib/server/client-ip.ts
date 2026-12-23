import { isIP } from 'node:net';

/**
 * The visitor's address to pass on to the API, or null when it is not known.
 *
 * Each proxy appends the address it saw to X-Forwarded-For, so only the entries added by our own proxies can be
 * believed; anything to their left was sent by the visitor and could be invented. WEB_TRUSTED_PROXY_HOPS says how many
 * proxies stand in front of this server (1: Caddy, Nginx or the hosting platform). Without a proxy Next.js itself
 * fills in the address of the connection. This server must not be open to the internet without its proxy, because
 * then nothing replaces a header the visitor made up.
 */
export function forwardedClientIp(forwardedFor: string | null | undefined): string | null {
  if (!forwardedFor) return null;
  const configured = Number(process.env.WEB_TRUSTED_PROXY_HOPS);
  const hops = Number.isInteger(configured) && configured > 0 ? configured : 1;
  const chain = forwardedFor.split(',').map((part) => part.trim());
  const candidate = (chain[Math.max(0, chain.length - hops)] ?? '')
    .replace(/^\[([^\]]+)\](:\d+)?$/, '$1')
    .replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1');
  return isIP(candidate) ? candidate : null;
}
