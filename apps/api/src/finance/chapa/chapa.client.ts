import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { chapaTestOnlyProblems } from '../../config/env.config.js';
import * as crypto from 'crypto';
import { Errors } from '@mafed/shared';

/**
 * Chapa API v2 client (server side only) — https://docs.chapa.global/docs/v2
 *
 *   POST {base}/v2/payments/hosted             hosted checkout  -> data.checkout_url
 *   GET  {base}/v2/payments/{ref}/verify       verification     -> data.status SUCCESS|PENDING|FAILED|…
 *   GET  {base}/v2/payments/methods            methods enabled for this merchant
 * Auth: `Authorization: Bearer <private key>`; payment creation also sends `Idempotency-Key`.
 * Amounts are integers in cents (10000 = 100.00 ETB). `merchant_reference` is at most 20 chars.
 *
 * Keys come only from the API process environment and are never returned, logged or sent to the
 * web app. TEST MODE ONLY: live keys, CHAPA_MODE other than "test", a non-Chapa API host and any
 * non-test checkout are refused, both at startup (env validation) and here on every call.
 */

/** The only mode this deployment supports. There is no switch to live mode anywhere. */
export type ChapaMode = 'test';

export interface ChapaMethod {
  slug: string;
  name: string;
  logo: string | null;
}

export interface ChapaConfigStatus {
  configured: boolean;
  mode: ChapaMode;
  apiBaseUrl: string;
  /** Names of required settings that are missing or inconsistent. Values are never exposed. */
  problems: string[];
  hasPublicKey: boolean;
  hasEncryptionKey: boolean;
  hasWebhookSecret: boolean;
  /** Method slugs the school accepts (filtered further by what Chapa reports as enabled). */
  acceptedMethodSlugs: string[];
}

export interface ChapaInitializeInput {
  merchantReference: string;
  idempotencyKey: string;
  amountEtb: number;
  preferredMethod?: string | null;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  phoneNumber?: string | null;
  callbackUrl: string | null;
  returnUrl: string | null;
  title: string;
  description: string;
  invoiceNumber: string;
}

export interface ChapaVerification {
  found: boolean;
  /** Chapa's payment status, lower-cased: success, pending, failed, cancelled, incomplete, blocked, auth_needed. */
  status: string;
  merchantReference: string | null;
  /** Gross amount Chapa collected (includes the service fee when the payer bears it). */
  amountEtb: number | null;
  /** Chapa's `service_fee`, when reported. */
  serviceFeeEtb: number | null;
  currency: string | null;
  chapaReference: string | null;
  method: string | null;
}

const DEFAULT_BASE_URL = 'https://api.chapa.global';
const REQUEST_TIMEOUT_MS = 15_000;
const METHODS_CACHE_MS = 10 * 60 * 1000;
/** Telebirr, CBE Birr, and CBE bank transfer when Chapa enables it for the merchant. */
const DEFAULT_ACCEPTED = ['telebirr', 'cbebirr', 'cbe'];

function env(name: string): string {
  return String(process.env[name] ?? '').trim();
}

/** Chapa sandbox hosted checkout: https://checkout.chapa.global/test/payment/hosted/TEST... */
export function isTestCheckoutUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const segs = u.pathname.split('/').filter(Boolean);
    return segs[0] === 'test' && /^TEST/.test(segs[segs.length - 1] ?? '');
  } catch {
    return false;
  }
}

export function isTestKey(key: string): boolean {
  return /^CHAPA_TEST_/i.test(key) || /_TEST-/i.test(key);
}

@Injectable()
export class ChapaClient implements OnApplicationBootstrap {
  private readonly logger = new Logger(ChapaClient.name);
  private methodsCache: { at: number; methods: ChapaMethod[] } | null = null;
  private methodsInFlight: Promise<void> | null = null;

  /** Loads the merchant's payment methods in the background so the first payments page does not wait on Chapa. */
  onApplicationBootstrap(): void {
    if (this.status().configured && process.env.NODE_ENV !== 'test') void this.refreshMethods();
  }

  /** One Chapa lookup at a time; a failure keeps the last good list. */
  private refreshMethods(): Promise<void> {
    if (!this.methodsInFlight) {
      this.methodsInFlight = (async () => {
        try {
          const { status, body } = await this.request('/v2/payments/methods', { method: 'GET' });
          if (status !== 200) {
            this.logger.warn(`Chapa methods lookup failed http=${status}: ${ChapaClient.message(body)}`);
            return;
          }
          this.methodsCache = { at: Date.now(), methods: this.parseMethods(body) };
        } catch (err) {
          this.logger.warn(`Chapa methods lookup failed: ${(err as Error)?.message ?? err}`);
        } finally {
          this.methodsInFlight = null;
        }
      })();
    }
    return this.methodsInFlight;
  }

  status(): ChapaConfigStatus {
    const mode: ChapaMode = 'test';
    const secret = env('CHAPA_SECRET_KEY');
    const publicKey = env('CHAPA_PUBLIC_KEY');
    const problems: string[] = [];
    if (!secret) problems.push('CHAPA_SECRET_KEY (private key) is not set');
    // Same TEST-only rules as startup validation, re-checked on every call (defence in depth).
    for (const p of chapaTestOnlyProblems(process.env)) problems.push(p.message);
    const accepted = (env('CHAPA_ENABLED_METHODS') || DEFAULT_ACCEPTED.join(','))
      .split(',')
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);
    return {
      configured: problems.length === 0,
      mode,
      apiBaseUrl: this.baseUrl(),
      problems,
      hasPublicKey: !!publicKey,
      hasEncryptionKey: !!env('CHAPA_ENCRYPTION_KEY'),
      hasWebhookSecret: !!env('CHAPA_WEBHOOK_SECRET'),
      acceptedMethodSlugs: accepted,
    };
  }

  baseUrl(): string {
    return (env('CHAPA_API_BASE_URL') || DEFAULT_BASE_URL).replace(/\/+$/, '');
  }

  /** Chapa requires HTTPS; a non-HTTPS URL (local development) is omitted rather than sent. */
  callbackUrl(): string | null {
    const url = env('CHAPA_CALLBACK_URL') || `${env('API_BASE_URL').replace(/\/+$/, '')}/finance/webhooks/chapa/callback`;
    return /^https:\/\//i.test(url) ? url : null;
  }

  /** Where Chapa sends the payer back. `extra` adds query parameters (e.g. the application number). */
  returnUrl(reference: string, extra?: Record<string, string>): string | null {
    const base =
      env('CHAPA_RETURN_URL') ||
      `${(env('PUBLIC_WEB_BASE_URL') || env('WEB_BASE_URL') || '').replace(/\/+$/, '')}/payments/chapa/return`;
    if (!/^https:\/\//i.test(base)) return null;
    const params = new URLSearchParams({ ref: reference, ...(extra ?? {}) });
    return `${base}${base.includes('?') ? '&' : '?'}${params.toString()}`;
  }

  private requireConfigured(): string {
    const s = this.status();
    if (!s.configured) {
      // Only setting names are reported, never values.
      this.logger.warn(`Chapa is not configured: ${s.problems.join('; ')}`);
      throw Errors.featureDisabled('chapa_payments');
    }
    return env('CHAPA_SECRET_KEY');
  }

  private async request(path: string, init: RequestInit & { headers?: Record<string, string> }): Promise<{ status: number; body: any }> {
    const secret = this.requireConfigured();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(`${this.baseUrl()}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${secret}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(init.headers ?? {}),
        },
      });
      const text = await res.text();
      let body: any = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = { message: text.slice(0, 300) };
      }
      return { status: res.status, body };
    } catch (err: any) {
      const reason = err?.name === 'AbortError' ? 'timed out' : 'unreachable';
      this.logger.warn(`Chapa ${init.method ?? 'GET'} ${path} ${reason}`);
      throw Errors.illegalState(`The payment gateway is ${reason}. Please try again shortly.`, 'GATEWAY_UNAVAILABLE');
    } finally {
      clearTimeout(timer);
    }
  }

  private static message(body: any): string {
    const m = body?.message;
    if (typeof m === 'string') return m.slice(0, 300);
    return JSON.stringify(m ?? body?.error ?? body ?? {}).slice(0, 300);
  }

  /** Confirms Chapa accepts the configured private key (read-only call, no money moves). */
  async checkAuthentication(): Promise<{ ok: boolean; httpStatus: number; message: string; enabledMethods: ChapaMethod[] }> {
    const { status, body } = await this.request('/v2/payments/methods', { method: 'GET' });
    const ok = status === 200 && String(body?.status).toLowerCase() === 'success';
    const methods = ok ? this.parseMethods(body) : [];
    if (ok) this.methodsCache = { at: Date.now(), methods };
    return { ok, httpStatus: status, message: ChapaClient.message(body), enabledMethods: methods };
  }

  private parseMethods(body: any): ChapaMethod[] {
    const list: any[] = Array.isArray(body?.data) ? body.data : [];
    return list
      .filter((m) => m && typeof m.slug === 'string')
      .filter((m) => m.can_process_payments !== false)
      .filter((m) => {
        const etb = m.supported_currencies?.ETB;
        if (!etb) return false;
        const et = etb.countries?.ET;
        return et ? et.is_enabled !== false : true;
      })
      .map((m) => ({ slug: String(m.slug).toLowerCase(), name: String(m.name ?? m.slug), logo: typeof m.logo === 'string' ? m.logo : null }));
  }

  /**
   * Methods actually enabled for this merchant in ETB (from Chapa), narrowed to the ones the school
   * accepts. Nothing is listed when Chapa cannot be asked — no method is ever invented.
   */
  async enabledMethods(): Promise<ChapaMethod[]> {
    const s = this.status();
    if (!s.configured) return [];
    if (!this.methodsCache) {
      await this.refreshMethods();
    } else if (Date.now() - this.methodsCache.at > METHODS_CACHE_MS) {
      // Serve the last list while a fresh one loads: method changes at Chapa are rare.
      void this.refreshMethods();
    }
    return this.methodsCache?.methods.filter((m) => this.accepted(m, s.acceptedMethodSlugs)) ?? [];
  }

  private accepted(m: ChapaMethod, accepted: string[]): boolean {
    // "cbe" admits CBE bank transfer variants (e.g. cbe, cbe_bank, cbebank) besides cbebirr.
    return accepted.some((a) => m.slug === a || (a === 'cbe' && /^cbe/.test(m.slug)));
  }

  async initialize(input: ChapaInitializeInput): Promise<{ checkoutUrl: string; chapaReference: string | null }> {
    const amountCents = Math.round(input.amountEtb * 100);
    if (amountCents < 100) throw Errors.validation('The minimum online payment is 1.00 ETB.');
    const customer: Record<string, string> = {};
    if (input.firstName) customer.first_name = input.firstName.slice(0, 50);
    if (input.lastName) customer.last_name = input.lastName.slice(0, 50);
    if (input.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) customer.email = input.email;
    const phone = normalizeEthiopianPhone(input.phoneNumber);
    if (phone) customer.phone_number = phone;

    const payload: Record<string, unknown> = {
      amount: amountCents,
      currency: 'ETB',
      merchant_reference: input.merchantReference,
      customization: {
        title: input.title.slice(0, 50),
        description: input.description.replace(/[^A-Za-z0-9 ._-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120),
      },
      meta: { invoice_number: input.invoiceNumber },
    };
    if (Object.keys(customer).length > 0) payload.customer = customer;
    if (input.preferredMethod) payload.preferred_payment_methods = [input.preferredMethod];
    if (input.callbackUrl) payload.callback_url = input.callbackUrl;
    if (input.returnUrl) payload.return_url = input.returnUrl;

    const { status, body } = await this.request('/v2/payments/hosted', {
      method: 'POST',
      headers: { 'Idempotency-Key': input.idempotencyKey },
      body: JSON.stringify(payload),
    });
    const checkoutUrl = body?.data?.checkout_url;
    if (status >= 400 || String(body?.status).toLowerCase() !== 'success' || typeof checkoutUrl !== 'string') {
      const msg = ChapaClient.message(body);
      this.logger.warn(`Chapa hosted checkout rejected ref=${input.merchantReference} http=${status}: ${msg}`);
      if (status >= 500 || status === 429) {
        // Chapa is down or overloaded: a temporary problem, not a refusal. Nothing was charged.
        throw Errors.illegalState('The payment gateway is temporarily unavailable. Nothing was charged. Please try again shortly.', 'GATEWAY_UNAVAILABLE');
      }
      throw Errors.illegalState(`The payment gateway rejected the checkout request: ${msg}`, 'GATEWAY_REJECTED');
    }
    // The final path segment of checkout_url is Chapa's payment reference.
    const last = checkoutUrl.split('?')[0]!.split('/').filter(Boolean).pop() ?? null;
    // TEST MODE ONLY: Chapa's sandbox checkout lives under /test/ with a TEST... reference. Anything
    // else is never handed to a payer.
    if (!isTestCheckoutUrl(checkoutUrl)) {
      this.logger.error(`Chapa returned a non-test checkout for ref=${input.merchantReference}; refused (test mode only).`);
      throw Errors.illegalState('Online payments are available in Chapa test mode only.', 'LIVE_MODE_DISABLED');
    }
    return { checkoutUrl, chapaReference: last };
  }

  async verify(merchantReference: string): Promise<ChapaVerification> {
    const { status, body } = await this.request(`/v2/payments/${encodeURIComponent(merchantReference)}/verify`, { method: 'GET' });
    if (status === 401 || status === 403) {
      throw Errors.illegalState('The payment gateway rejected the configured credentials.', 'GATEWAY_AUTH_FAILED');
    }
    const data = body?.data && typeof body.data === 'object' ? body.data : null;
    if (status === 404 || (status === 400 && !data)) {
      return { found: false, status: 'not_found', merchantReference, amountEtb: null, serviceFeeEtb: null, currency: null, chapaReference: null, method: null };
    }
    if (status >= 400 || !data) {
      throw Errors.illegalState(`Payment verification failed: ${ChapaClient.message(body)}`, 'GATEWAY_UNAVAILABLE');
    }
    const cents = Number(data.amount);
    const feeCents = data.service_fee === undefined || data.service_fee === null ? NaN : Number(data.service_fee);
    return {
      found: true,
      status: String(data.status ?? '').toLowerCase(),
      merchantReference: data.merchant_reference ?? null,
      amountEtb: Number.isFinite(cents) ? Math.round(cents) / 100 : null,
      serviceFeeEtb: Number.isFinite(feeCents) ? Math.round(feeCents) / 100 : null,
      currency: data.currency ? String(data.currency).toUpperCase() : null,
      chapaReference: data.chapa_reference ?? null,
      method: data.payment_method ? String(data.payment_method).toLowerCase() : null,
    };
  }

  /**
   * Webhook authenticity (v2): `x-chapa-signature` = hex HMAC-SHA256(key = webhook secret,
   * message = exact raw body bytes). The optional `chapa-signature` (secret signed with itself)
   * is accepted as a fallback. Without CHAPA_WEBHOOK_SECRET no webhook is trusted.
   */
  verifyWebhookSignature(rawBody: string, headers: Record<string, unknown>): boolean {
    const secret = env('CHAPA_WEBHOOK_SECRET');
    if (!secret) return false;
    const header = (name: string) => {
      const v = headers[name];
      return typeof v === 'string' ? v.trim() : Array.isArray(v) ? String(v[0] ?? '').trim() : '';
    };
    const payloadSig = header('x-chapa-signature');
    if (payloadSig && safeEqualHex(payloadSig, crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex'))) return true;
    const secretSig = header('chapa-signature');
    if (secretSig && safeEqualHex(secretSig, crypto.createHmac('sha256', secret).update(secret, 'utf8').digest('hex'))) return true;
    return false;
  }
}

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a.toLowerCase(), 'utf8');
  const y = Buffer.from(b.toLowerCase(), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Ethiopian mobile numbers as 10 digits (09xxxxxxxx / 07xxxxxxxx); anything else is omitted. */
export function normalizeEthiopianPhone(raw?: string | null): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^\d]/g, '');
  if (d.startsWith('251') && d.length === 12) d = `0${d.slice(3)}`;
  if (d.length === 9 && /^[79]/.test(d)) d = `0${d}`;
  return /^0[79]\d{8}$/.test(d) ? d : null;
}

/** merchant_reference: unique, ≤ 20 characters (Chapa v2). Example: MF261208A1B2C3D4E5 (18). */
export function generateMerchantReference(): string {
  const d = new Date();
  const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  return `MF${ymd}${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}
