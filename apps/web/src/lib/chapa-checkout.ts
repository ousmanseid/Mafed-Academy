/**
 * The one way every payment screen (student, guardian, applicant) starts a Chapa checkout and leaves for it.
 *
 * - The browser never sends an amount; the server computes it from the invoice and reuses an open attempt, so
 *   pressing Pay again, refreshing or retrying after a timeout continues the same transaction.
 * - The request has a time limit: a slow gateway or network shows a clear message instead of an endless spinner.
 * - The payer always goes straight to Chapa's hosted checkout in the same tab. When Chapa can send them back
 *   (a public HTTPS return address), it returns them to the status page; otherwise the payment screen checks the
 *   open payment with Chapa as soon as they come back, and the server's sweep settles it in any case.
 */

export const CHAPA_CHECKOUT_TIMEOUT_MS = 45_000;
const CHECKOUT_KEY = (txRef: string) => `mafed_chapa_checkout:${txRef}`;

export interface ChapaCheckoutStart {
  txRef: string;
  checkoutUrl: string;
  amountEtb?: number;
  reused?: boolean;
  returnsToSite?: boolean;
}

export class ChapaCheckoutError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

const unwrap = (body: any) => (body && typeof body === 'object' && 'data' in body && !('txRef' in body) ? body.data : body);

export async function startChapaCheckout(
  url: string,
  payload: Record<string, unknown>,
  headers: Record<string, string> = {},
): Promise<ChapaCheckoutStart> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHAPA_CHECKOUT_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const body = await res.json().catch(() => null);
    const out = unwrap(body);
    if (!res.ok || typeof out?.checkoutUrl !== 'string' || typeof out?.txRef !== 'string') {
      const message = body?.error?.message || body?.message;
      const retryable = res.status >= 500 || res.status === 409 || res.status === 429;
      throw new ChapaCheckoutError(
        message ||
          (res.status >= 500
            ? 'The payment service is not responding right now. Nothing was charged. Please try again in a moment.'
            : 'The payment could not be started.'),
        retryable,
      );
    }
    return out as ChapaCheckoutStart;
  } catch (err: any) {
    if (err instanceof ChapaCheckoutError) throw err;
    if (err?.name === 'AbortError') {
      throw new ChapaCheckoutError(
        'Starting the payment is taking too long. Nothing was charged. Try again: an open checkout is continued, not started twice.',
        true,
      );
    }
    throw new ChapaCheckoutError('Unable to reach the server. Check your connection; nothing was charged.', true);
  } finally {
    clearTimeout(timer);
  }
}

/** Leaves for Chapa's hosted checkout in the same tab. */
export function goToChapaCheckout(out: ChapaCheckoutStart, _statusPage?: string): void {
  try {
    sessionStorage.setItem(CHECKOUT_KEY(out.txRef), out.checkoutUrl);
  } catch {
    // Private mode: nothing else depends on it.
  }
  window.location.assign(out.checkoutUrl);
}

/**
 * Asks the server to check an open payment with Chapa (the payer came back without Chapa's redirect).
 * Resolves with the payment's status, or null when it could not be checked; never throws.
 */
export async function checkChapaPayment(statusUrl: string, headers: Record<string, string> = {}): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(statusUrl, { credentials: 'include', cache: 'no-store', headers, signal: controller.signal });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    const out = unwrap(body);
    return typeof out?.status === 'string' ? out.status : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The checkout link remembered for an attempt that cannot return to this site (only http(s) links). */
export function rememberedCheckoutUrl(txRef: string): string | null {
  try {
    const url = sessionStorage.getItem(CHECKOUT_KEY(txRef));
    return url && /^https?:\/\//i.test(url) ? url : null;
  } catch {
    return null;
  }
}

export function chapaStatusPage(txRef: string, applicationNumber?: string): string {
  const q = new URLSearchParams({ ref: txRef });
  if (applicationNumber) q.set('application', applicationNumber);
  return `/payments/chapa/return?${q.toString()}`;
}
