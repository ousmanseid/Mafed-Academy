/**
 * The one way every payment screen (student, guardian, applicant) starts a Chapa checkout and leaves for it.
 *
 * - The browser never sends an amount; the server computes it from the invoice and reuses an open attempt, so
 *   pressing Pay again, refreshing or retrying after a timeout continues the same transaction.
 * - The request has a time limit: a slow gateway or network shows a clear message instead of an endless spinner.
 * - No blank tab is opened in advance. When Chapa can send the payer back to this site (production), the same
 *   tab goes to Chapa. When it cannot (no public HTTPS return address, e.g. local development), the payer goes to
 *   the status page, which offers a link to open the checkout.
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

/** Leaves for Chapa (same tab) or, when Chapa cannot return here, for the status page with a checkout link. */
export function goToChapaCheckout(out: ChapaCheckoutStart, statusPage: string): void {
  if (out.returnsToSite === false) {
    try {
      sessionStorage.setItem(CHECKOUT_KEY(out.txRef), out.checkoutUrl);
    } catch {
      // Private mode: the status page still verifies the payment; it just cannot offer the link.
    }
    window.location.assign(statusPage);
    return;
  }
  window.location.assign(out.checkoutUrl);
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
