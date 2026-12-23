/**
 * Base URL used in every link the system emails (contract review, tracking, account setup).
 *
 * PUBLIC_WEB_BASE_URL wins when set; otherwise WEB_BASE_URL. Links on a loopback host
 * (localhost, 127.x, ::1, 0.0.0.0) only open on the machine running the web app, so a candidate
 * clicking them from Gmail on a phone or another computer cannot reach the page. Callers use
 * `isLoopback` to warn HR instead of silently sending an unusable link.
 */
export interface PublicWebBaseUrl {
  url: string;
  isLoopback: boolean;
  source: 'PUBLIC_WEB_BASE_URL' | 'WEB_BASE_URL' | 'default';
}

const LOOPBACK_HOST = /^(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[?::1\]?)$/i;

export function isLoopbackUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
    return LOOPBACK_HOST.test(host) || host.endsWith('.localhost');
  } catch {
    return true;
  }
}

export function isProductionSafeHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !isLoopbackUrl(url);
  } catch {
    return false;
  }
}

export function resolvePublicWebBaseUrl(env: NodeJS.ProcessEnv = process.env): PublicWebBaseUrl {
  const pub = env.PUBLIC_WEB_BASE_URL?.trim();
  const web = env.WEB_BASE_URL?.trim();
  const source: PublicWebBaseUrl['source'] = pub ? 'PUBLIC_WEB_BASE_URL' : web ? 'WEB_BASE_URL' : 'default';
  const url = (pub || web || 'http://localhost:3000').replace(/\/+$/, '');
  return { url, isLoopback: isLoopbackUrl(url), source };
}

export const LOOPBACK_LINK_WARNING =
  'Email links point to a localhost address, so they only open on the computer running Mafed Academy. ' +
  'A candidate opening the email on a phone or another computer cannot reach the contract page. ' +
  'Set PUBLIC_WEB_BASE_URL (for example https://your-school-domain or http://<this-computer-LAN-IP>:3000) ' +
  'in the API environment, restart the API, then use Resend Contract Link.';
