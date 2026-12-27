import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as crypto from 'crypto';
import {
  ChapaClient,
  generateMerchantReference,
  isTestCheckoutUrl,
  isTestKey,
  normalizeEthiopianPhone,
} from '../../src/finance/chapa/chapa.client.js';
import { validateEnv } from '../../src/config/env.config.js';
import { ChapaPaymentService } from '../../src/finance/chapa/chapa-payment.service.js';

const ENV_KEYS = [
  'CHAPA_MODE', 'CHAPA_SECRET_KEY', 'CHAPA_PUBLIC_KEY', 'CHAPA_WEBHOOK_SECRET', 'CHAPA_API_BASE_URL',
  'CHAPA_CALLBACK_URL', 'CHAPA_RETURN_URL', 'CHAPA_ENABLED_METHODS', 'CHAPA_ENCRYPTION_KEY', 'API_BASE_URL', 'WEB_BASE_URL', 'PUBLIC_WEB_BASE_URL',
];
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.CHAPA_MODE = 'test';
  process.env.CHAPA_SECRET_KEY = 'CHAPA_TEST_unit_private';
  process.env.CHAPA_PUBLIC_KEY = 'CHAPA_TEST_unit_public';
  process.env.CHAPA_WEBHOOK_SECRET = 'unit-webhook-secret';
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

function stubFetch(handler: (url: string, init: RequestInit) => { status: number; body: unknown }) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = handler(url, init);
    return new Response(JSON.stringify(r.body), { status: r.status });
  }));
  return calls;
}

describe('ChapaClient configuration', () => {
  it('reports missing keys by name only and refuses to call Chapa', async () => {
    delete process.env.CHAPA_SECRET_KEY;
    const c = new ChapaClient();
    const s = c.status();
    expect(s.configured).toBe(false);
    expect(s.problems.join(' ')).toContain('CHAPA_SECRET_KEY');
    expect(JSON.stringify(s)).not.toContain('CHAPA_TEST_unit_public');
    await expect(c.verify('MF1')).rejects.toMatchObject({ subCode: 'FEATURE_DISABLED' });
  });

  it('is TEST MODE ONLY: live mode, live keys and foreign hosts are refused at runtime', async () => {
    expect(new ChapaClient().status()).toMatchObject({ configured: true, mode: 'test', problems: [] });

    process.env.CHAPA_MODE = 'live';
    let s = new ChapaClient().status();
    expect(s.configured).toBe(false);
    expect(s.mode).toBe('test');
    expect(s.problems.join(' ')).toContain('Only CHAPA_MODE=test is permitted');
    process.env.CHAPA_MODE = 'test';

    process.env.CHAPA_SECRET_KEY = 'CHAPA_LIVE_PRIV_unit';
    s = new ChapaClient().status();
    expect(s.configured).toBe(false);
    expect(s.problems.join(' ')).toContain('CHAPA_SECRET_KEY must be a Chapa TEST key');
    expect(JSON.stringify(s)).not.toContain('CHAPA_LIVE_PRIV_unit');
    // No request ever leaves with a live key.
    const calls = stubFetch(() => ({ status: 200, body: { status: 'success', data: [] } }));
    await expect(new ChapaClient().checkAuthentication()).rejects.toMatchObject({ subCode: 'FEATURE_DISABLED' });
    expect(calls).toHaveLength(0);
    process.env.CHAPA_SECRET_KEY = 'CHAPA_TEST_unit_private';

    process.env.CHAPA_PUBLIC_KEY = 'CHAPA_LIVE_PUB_unit';
    expect(new ChapaClient().status().configured).toBe(false);
    process.env.CHAPA_PUBLIC_KEY = 'CHAPA_TEST_unit_public';
    process.env.CHAPA_ENCRYPTION_KEY = 'CHAPA_LIVE_ENC_unit';
    expect(new ChapaClient().status().configured).toBe(false);
    process.env.CHAPA_ENCRYPTION_KEY = 'CHAPA_TEST_ENC_unit';
    process.env.CHAPA_API_BASE_URL = 'https://evil.example';
    expect(new ChapaClient().status().configured).toBe(false);
    delete process.env.CHAPA_API_BASE_URL;
    expect(new ChapaClient().status().configured).toBe(true);
    expect(isTestKey('CHASECK_TEST-abc')).toBe(true);
    expect(isTestKey('CHASECK-abc')).toBe(false);
  });

  it('stops the API at startup on live mode or any live credential (values never echoed)', () => {
    const base = { ...process.env, NODE_ENV: 'development' };
    expect(() => validateEnv({ ...base })).not.toThrow();
    expect(validateEnv({ ...base, CHAPA_MODE: '' }).CHAPA_MODE).toBe('test');
    const bad: Array<[Record<string, string>, string]> = [
      [{ CHAPA_MODE: 'live' }, 'CHAPA_MODE'],
      [{ CHAPA_MODE: 'LIVE' }, 'CHAPA_MODE'],
      [{ CHAPA_SECRET_KEY: 'CHAPA_LIVE_PRIV_secretvalue1' }, 'CHAPA_SECRET_KEY'],
      [{ CHAPA_SECRET_KEY: 'CHASECK-secretvalue1' }, 'CHAPA_SECRET_KEY'],
      [{ CHAPA_PUBLIC_KEY: 'CHAPA_LIVE_PUB_secretvalue1' }, 'CHAPA_PUBLIC_KEY'],
      [{ CHAPA_ENCRYPTION_KEY: 'CHAPA_LIVE_ENC_secretvalue1' }, 'CHAPA_ENCRYPTION_KEY'],
      [{ CHAPA_API_BASE_URL: 'https://payments.example.com' }, 'CHAPA_API_BASE_URL'],
    ];
    for (const [over, key] of bad) {
      let message = '';
      try {
        validateEnv({ ...base, ...over });
      } catch (e: any) {
        message = String(e?.message ?? e);
      }
      expect(message, key).toContain(key);
      expect(message).not.toContain('secretvalue1');
    }
    // A local test double is allowed outside production only.
    expect(() => validateEnv({ ...base, CHAPA_API_BASE_URL: 'http://127.0.0.1:4199' })).not.toThrow();
  });

  it('accepts only Chapa sandbox checkout URLs', () => {
    expect(isTestCheckoutUrl('https://checkout.chapa.global/test/payment/hosted/TEST1666485f')).toBe(true);
    expect(isTestCheckoutUrl('https://checkout.chapa.global/payment/hosted/1666485f')).toBe(false);
    expect(isTestCheckoutUrl('https://checkout.chapa.global/pay/CHREF9')).toBe(false);
    expect(isTestCheckoutUrl('http://checkout.chapa.global/test/payment/hosted/TEST1')).toBe(false);
  });

  it('omits non-HTTPS callback/return URLs (Chapa requires HTTPS)', () => {
    process.env.API_BASE_URL = 'http://localhost:4000/api/v1';
    process.env.WEB_BASE_URL = 'http://localhost:3000';
    const c = new ChapaClient();
    expect(c.callbackUrl()).toBeNull();
    expect(c.returnUrl('MF1')).toBeNull();
    process.env.CHAPA_RETURN_URL = 'https://school.example/payments/chapa/return';
    expect(c.returnUrl('MF1')).toBe('https://school.example/payments/chapa/return?ref=MF1');
  });
});

describe('ChapaClient v2 calls', () => {
  it('creates hosted checkout in cents with the idempotency key and bearer auth', async () => {
    const calls = stubFetch(() => ({ status: 200, body: { status: 'success', data: { checkout_url: 'https://checkout.chapa.global/test/payment/hosted/TESTCHREF9' } } }));
    const out = await new ChapaClient().initialize({
      merchantReference: 'MF2612081234567890',
      idempotencyKey: 'pay-1',
      amountEtb: 1234.5,
      phoneNumber: '+251 911 223344',
      callbackUrl: null,
      returnUrl: 'https://x.example/r?ref=1',
      title: 'MAFED Academy Fees',
      description: 'Invoice INV/1 (Tuition)',
      invoiceNumber: 'INV/1',
    });
    expect(out).toEqual({ checkoutUrl: 'https://checkout.chapa.global/test/payment/hosted/TESTCHREF9', chapaReference: 'TESTCHREF9' });
    const { url, init } = calls[0]!;
    expect(url).toBe('https://api.chapa.global/v2/payments/hosted');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer CHAPA_TEST_unit_private');
    expect(headers['Idempotency-Key']).toBe('pay-1');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ amount: 123450, currency: 'ETB', merchant_reference: 'MF2612081234567890' });
    // The payer chooses the method on Chapa's page: none is suggested from here.
    expect(body.preferred_payment_methods).toBeUndefined();
    expect(body.customer.phone_number).toBe('0911223344');
    expect(body.callback_url).toBeUndefined();
  });

  it('opens the checkout without the stored phone number when Chapa does not accept it', async () => {
    const calls = stubFetch((_url: string, init: RequestInit) =>
      JSON.parse(String(init.body)).customer?.phone_number
        ? { status: 400, body: { status: 'error', message: 'phone number is not valid for country code 251' } }
        : { status: 200, body: { status: 'success', data: { checkout_url: 'https://checkout.chapa.global/test/payment/hosted/TESTCHREF9' } } },
    );
    const out = await new ChapaClient().initialize({ merchantReference: 'MF1', idempotencyKey: 'k', amountEtb: 10, phoneNumber: '0911223344', callbackUrl: null, returnUrl: null, title: 't', description: 'd', invoiceNumber: 'i' });
    expect(out.chapaReference).toBe('TESTCHREF9');
    expect(calls).toHaveLength(2);
    expect(JSON.parse(String(calls[1]!.init.body)).merchant_reference).toBe('MF1');
  });

  it('refuses a non-test (live) checkout returned by the gateway', async () => {
    stubFetch(() => ({ status: 200, body: { status: 'success', data: { checkout_url: 'https://checkout.chapa.global/payment/hosted/LIVEREF1' } } }));
    await expect(
      new ChapaClient().initialize({ merchantReference: 'MF1', idempotencyKey: 'k', amountEtb: 10, callbackUrl: null, returnUrl: null, title: 't', description: 'd', invoiceNumber: 'i' }),
    ).rejects.toMatchObject({ subCode: 'LIVE_MODE_DISABLED' });
  });

  it('surfaces a gateway rejection without inventing a checkout', async () => {
    stubFetch(() => ({ status: 409, body: { status: 'error', message: 'Merchant reference has been used before' } }));
    await expect(
      new ChapaClient().initialize({ merchantReference: 'MF1', idempotencyKey: 'k', amountEtb: 10, callbackUrl: null, returnUrl: null, title: 't', description: 'd', invoiceNumber: 'i' }),
    ).rejects.toMatchObject({ subCode: 'GATEWAY_REJECTED' });
  });

  it('parses verification (cents → ETB, upper-case status) and not-found', async () => {
    stubFetch((url) => url.includes('MISSING')
      ? { status: 404, body: { status: 'error', message: 'Payment not found' } }
      : { status: 200, body: { status: 'success', data: { status: 'SUCCESS', amount: 123450, currency: 'ETB', merchant_reference: 'MF1', chapa_reference: 'CH1', payment_method: 'cbebirr' } } });
    const c = new ChapaClient();
    expect(await c.verify('MF1')).toMatchObject({ found: true, status: 'success', amountEtb: 1234.5, currency: 'ETB', method: 'cbebirr', merchantReference: 'MF1' });
    expect(await c.verify('MISSING')).toMatchObject({ found: false, status: 'not_found' });
  });

  it('reports Chapa service_fee (observed in the sandbox: amount 461250 = 450000 + fee 11250)', async () => {
    stubFetch(() => ({ status: 200, body: { status: 'success', data: { status: 'SUCCESS', amount: 461250, service_fee: 11250, currency: 'ETB', merchant_reference: 'MF1' } } }));
    expect(await new ChapaClient().verify('MF1')).toMatchObject({ amountEtb: 4612.5, serviceFeeEtb: 112.5 });
  });
});

describe('webhook signature and references', () => {
  it('accepts only an HMAC of the exact raw body with the webhook secret', () => {
    const c = new ChapaClient();
    const raw = '{"event":"payment.success","merchant_reference":"MF1"}';
    const good = crypto.createHmac('sha256', 'unit-webhook-secret').update(raw).digest('hex');
    expect(c.verifyWebhookSignature(raw, { 'x-chapa-signature': good })).toBe(true);
    expect(c.verifyWebhookSignature(raw + ' ', { 'x-chapa-signature': good })).toBe(false);
    expect(c.verifyWebhookSignature(raw, { 'x-chapa-signature': 'deadbeef' })).toBe(false);
    expect(c.verifyWebhookSignature(raw, {})).toBe(false);
    delete process.env.CHAPA_WEBHOOK_SECRET;
    expect(c.verifyWebhookSignature(raw, { 'x-chapa-signature': good })).toBe(false);
  });

  it('generates unique merchant references within Chapa’s 20-character limit', () => {
    const refs = new Set(Array.from({ length: 500 }, () => generateMerchantReference()));
    expect(refs.size).toBe(500);
    for (const r of refs) expect(r).toMatch(/^MF\d{6}[0-9A-F]{10}$/);
    expect([...refs][0]!.length).toBeLessThanOrEqual(20);
  });

  it('normalises Ethiopian phone numbers or omits them', () => {
    expect(normalizeEthiopianPhone('+251911223344')).toBe('0911223344');
    expect(normalizeEthiopianPhone('0711223344')).toBe('0711223344');
    expect(normalizeEthiopianPhone('12345')).toBeNull();
  });
});

describe('ChapaPaymentService amount check', () => {
  const svc = Object.create(ChapaPaymentService.prototype) as any;
  const v = (amountEtb: number | null, serviceFeeEtb: number | null, extra: Record<string, unknown> = {}) => ({
    found: true, status: 'success', merchantReference: 'MF1', amountEtb, serviceFeeEtb, currency: 'ETB', chapaReference: null, method: null, ...extra,
  });
  it('accepts the order amount gross or net of the fee Chapa reports', () => {
    expect(svc.mismatch(v(4500, null), 'MF1', 4500)).toBeNull();
    expect(svc.mismatch(v(4500, 112.5), 'MF1', 4500)).toBeNull();
    expect(svc.mismatch(v(4612.5, 112.5), 'MF1', 4500)).toBeNull();
  });
  it('still quarantines any other difference, currency or reference', () => {
    expect(svc.mismatch(v(4612.5, null), 'MF1', 4500)).toMatch(/Amount mismatch/);
    expect(svc.mismatch(v(4600, 112.5), 'MF1', 4500)).toMatch(/Amount mismatch/);
    expect(svc.mismatch(v(1, 0), 'MF1', 4500)).toMatch(/Amount mismatch/);
    expect(svc.mismatch(v(4500, null, { currency: 'USD' }), 'MF1', 4500)).toMatch(/Currency mismatch/);
    expect(svc.mismatch(v(4500, null, { merchantReference: 'MF2' }), 'MF1', 4500)).toMatch(/Reference mismatch/);
  });
});
