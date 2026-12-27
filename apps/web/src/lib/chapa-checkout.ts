/**
 * The one way every payment screen (student, guardian, applicant) starts a Chapa checkout.
 *
 * - The browser never sends an amount; the server computes it from the invoice and reuses an open attempt, so
 *   pressing Pay again, refreshing or retrying after a timeout continues the same transaction.
 * - The payer chooses telebirr, CBE Birr or another method, and enters its details, on Chapa's own page.
 * - The page goes to Chapa's hosted checkout, and Chapa sends the payer back to /payments/chapa/return
 *   (`redirectToChapaCheckout`). Chapa can only return to an HTTPS address; without one (a local address) the
 *   checkout opens in a new tab instead, so the payer is not left on Chapa's page. That tab is opened
 *   synchronously inside the click (`openCheckoutTab`) so pop-up blockers allow it.
 * - The original tab watches the payment (`watchChapaPayment`): it asks the server (which verifies with Chapa)
 *   on a short back-off schedule, immediately when the payer comes back to the tab, when the server announces
 *   a finance update, and when the return page in the Chapa tab reports the outcome. A payment is never
 *   treated as paid on the browser's word: only the server's verified status counts.
 */

export const CHAPA_CHECKOUT_TIMEOUT_MS = 45_000;
/** sessionStorage prefix of the payment each screen is tracking. */
export const TRACK_KEY = 'mafed_chapa_tracking';
const CHECKOUT_KEY = (txRef: string) => `mafed_chapa_checkout:${txRef}`;

export interface ChapaCheckoutStart {
  txRef: string;
  checkoutUrl: string;
  amountEtb?: number;
  reused?: boolean;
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

const PREPARING_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Opening Chapa checkout…</title>
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;font-family:Inter,system-ui,sans-serif;background:#f8fafc;color:#0f172a;display:flex;min-height:100vh;align-items:center;justify-content:center">
<div style="text-align:center;padding:24px;max-width:360px">
<div style="width:36px;height:36px;margin:0 auto 16px;border:4px solid #cbd5e1;border-top-color:#7ac142;border-radius:50%;animation:s 0.9s linear infinite"></div>
<p style="font-weight:600;margin:0 0 6px">Opening Chapa secure checkout…</p>
<p style="font-size:13px;color:#475569;margin:0">MAFED Academy is preparing your payment. Your MAFED Academy tab stays open.</p>
</div><style>@keyframes s{to{transform:rotate(360deg)}}</style></body></html>`;

/**
 * Opens the tab the checkout will load in. Call it synchronously in the Pay button's click handler, before
 * any await, or the browser treats it as an unwanted pop-up. Returns null when the browser blocked it.
 */
export function openCheckoutTab(): Window | null {
  if (typeof window === 'undefined') return null;
  try {
    const tab = window.open('', '_blank');
    if (!tab) return null;
    try {
      tab.document.open();
      tab.document.write(PREPARING_HTML);
      tab.document.close();
      // The Chapa page must not be able to reach back into this application.
      tab.opener = null;
    } catch {
      // Some browsers do not allow writing to it; it still navigates below.
    }
    return tab;
  } catch {
    return null;
  }
}

/** Closes a tab opened by openCheckoutTab when the checkout could not be started. */
export function closeCheckoutTab(tab: Window | null | undefined) {
  try {
    if (tab && !tab.closed) tab.close();
  } catch {
    // ignore
  }
}

const isCheckoutLink = (url: string) => /^https:\/\//i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)[:/]/i.test(url);

function rememberCheckout(out: ChapaCheckoutStart) {
  try {
    sessionStorage.setItem(CHECKOUT_KEY(out.txRef), out.checkoutUrl);
  } catch {
    // Private mode: nothing else depends on it.
  }
}

/** Takes this page to Chapa's hosted checkout. Returns false when the link is not a checkout link. */
export function redirectToChapaCheckout(out: ChapaCheckoutStart): boolean {
  if (!isCheckoutLink(out.checkoutUrl)) return false;
  rememberCheckout(out);
  window.location.assign(out.checkoutUrl);
  return true;
}

/**
 * Sends the prepared tab to Chapa's hosted checkout. Returns false when there is no tab (the pop-up was
 * blocked or the payer closed it): the screen then shows an "Open Chapa checkout" link, which opens a new
 * tab from the payer's own click. The Mafed Academy tab is never redirected.
 */
export function goToChapaCheckout(out: ChapaCheckoutStart, tab?: Window | null): boolean {
  rememberCheckout(out);
  if (!isCheckoutLink(out.checkoutUrl)) {
    closeCheckoutTab(tab);
    return false;
  }
  if (tab && !tab.closed) {
    try {
      tab.location.replace(out.checkoutUrl);
      return true;
    } catch {
      closeCheckoutTab(tab);
    }
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------
// Watching a payment from the original tab
// ---------------------------------------------------------------------------------------------------------

const CHANNEL = 'mafed-chapa-payments';
export const OPEN_PAYMENT_STATUSES = ['Initiated', 'Pending'];
export const PAID_PAYMENT_STATUSES = ['Verified', 'Allocated', 'Receipted'];

/** Called by the return page (in the Chapa tab) so the Mafed Academy tab learns the outcome at once. */
export function announceChapaStatus(txRef: string, status: string) {
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage({ txRef, status });
    ch.close();
  } catch {
    // Old browsers: the watcher's own checks still find it.
  }
}

export interface ChapaAttemptSnapshot {
  status: string;
  verified: boolean;
  receiptNumber: string | null;
  applicationFinanceStatus: string | null;
  workflowSynced: boolean;
}

export interface ChapaWatchOptions {
  headers?: Record<string, string>;
  /** Subscribe to authenticated SSE /realtime/stream updates. Keep false on public applicant pages. */
  useRealtime?: boolean;
  /** Called with every status the server reports (deduplicated). */
  onStatus: (status: string, snapshot?: ChapaAttemptSnapshot) => void;
  /** Called when the watcher stops checking on its own (outcome known, or it timed out). */
  onStop?: (reason: 'final' | 'timeout') => void;
  /** Total time to keep checking. Default 20 minutes. */
  maxMs?: number;
  /** Check right away (a payment started before this page was opened) instead of after the first pause. */
  checkFirst?: boolean;
}

// Quick checks first (a payment usually completes within a minute), then slower ones.
const WATCH_SCHEDULE_MS = [4000, 4000, 5000, 5000, 6000, 8000, 10000, 15000];

/**
 * Watches one payment until it is final (and, when linked to an application or returning case, until
 * its workflow flag is synced and receipted). Never blocks the page; returns a function that stops watching.
 */
export function watchChapaPayment(statusUrl: string, txRef: string, opts: ChapaWatchOptions): () => void {
  const maxMs = opts.maxMs ?? 20 * 60_000;
  const started = Date.now();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let attempt = 0;
  let lastKey: string | null = null;
  let settlingPolls = 0;
  const cleanups: Array<() => void> = [];

  const stop = (reason?: 'final' | 'timeout') => {
    if (stopped) return;
    stopped = true;
    if (timer) clearTimeout(timer);
    for (const c of cleanups) c();
    if (reason) opts.onStop?.(reason);
  };

  const report = (snap: ChapaAttemptSnapshot) => {
    const key = `${snap.status}|${snap.receiptNumber ?? ''}|${snap.workflowSynced ? '1' : '0'}`;
    if (key !== lastKey) {
      lastKey = key;
      opts.onStatus(snap.status, snap);
    }
    const isOpen = OPEN_PAYMENT_STATUSES.includes(snap.status);
    const isFailed = !isOpen && !PAID_PAYMENT_STATUSES.includes(snap.status);
    if (isFailed) {
      stop('final');
      return;
    }
    if (PAID_PAYMENT_STATUSES.includes(snap.status)) {
      const fullySynced = Boolean(snap.receiptNumber) && snap.workflowSynced;
      if (fullySynced || settlingPolls >= 10) {
        stop('final');
      } else {
        settlingPolls += 1;
      }
    }
  };

  const schedule = () => {
    if (stopped) return;
    if (Date.now() - started > maxMs) {
      stop('timeout');
      return;
    }
    if (timer) clearTimeout(timer);
    const delay = settlingPolls > 0 ? 2500 : WATCH_SCHEDULE_MS[Math.min(attempt, WATCH_SCHEDULE_MS.length - 1)];
    attempt++;
    timer = setTimeout(() => void check(), delay);
  };

  const check = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      const snap = await checkChapaAttempt(statusUrl, opts.headers);
      if (snap) report(snap);
    } finally {
      inFlight = false;
      schedule();
    }
  };

  // Back in this tab (after paying in the Chapa tab): check right away.
  const onVisible = () => {
    if (document.visibilityState === 'visible') void check();
  };
  window.addEventListener('focus', onVisible);
  document.addEventListener('visibilitychange', onVisible);
  cleanups.push(() => {
    window.removeEventListener('focus', onVisible);
    document.removeEventListener('visibilitychange', onVisible);
  });

  // The return page in the Chapa tab reports the outcome; the server is still asked (it is the authority).
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (e) => {
      if (e.data?.txRef === txRef) void check();
    };
    cleanups.push(() => ch.close());
  } catch {
    // not supported
  }

  // Only authenticated screens subscribe to the server's SSE stream; public applicants poll + use BroadcastChannel
  // so a 401 from /realtime/stream never kicks them to /login.
  if (opts.useRealtime !== false) {
    void import('@/hooks/use-realtime-sync')
      .then(({ subscribeRealtime }) => {
        if (stopped) return;
        const off = subscribeRealtime((domain) => {
          if (domain === 'finance' || domain === null) void check();
        });
        cleanups.push(off);
      })
      .catch(() => undefined);
  }

  if (opts.checkFirst) void check();
  else schedule();
  return () => stop();
}

/**
 * Fetches the payment attempt snapshot from the server (never throws).
 */
export async function checkChapaAttempt(statusUrl: string, headers: Record<string, string> = {}): Promise<ChapaAttemptSnapshot | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(statusUrl, { credentials: 'include', cache: 'no-store', headers, signal: controller.signal });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    const out = unwrap(body);
    if (typeof out?.status !== 'string') return null;
    return {
      status: out.status,
      verified: Boolean(out.verified ?? PAID_PAYMENT_STATUSES.includes(out.status)),
      receiptNumber: typeof out.receiptNumber === 'string' ? out.receiptNumber : null,
      applicationFinanceStatus: typeof out.applicationFinanceStatus === 'string' ? out.applicationFinanceStatus : null,
      // Older API responses omit workflowSynced; default true unless an explicit false is returned.
      workflowSynced: out.workflowSynced !== false,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks the server to check an open payment with Chapa (the payer came back without Chapa's redirect).
 * Resolves with the payment's status, or null when it could not be checked; never throws.
 */
export async function checkChapaPayment(statusUrl: string, headers: Record<string, string> = {}): Promise<string | null> {
  const snap = await checkChapaAttempt(statusUrl, headers);
  return snap?.status ?? null;
}

/** The return page has shown the outcome: the fees page need not track and announce this payment again. */
export function forgetTrackedPayment(txRef: string) {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(`${TRACK_KEY}:`) && sessionStorage.getItem(key) === txRef) sessionStorage.removeItem(key);
    }
  } catch {
    // storage unavailable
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
