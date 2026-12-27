import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SmsPage from '../src/app/(authenticated)/admin/super/sms/page';
import { NotificationPreferencesPanel } from '../src/components/profile/notification-preferences-panel';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLElement;
const calls: Array<{ url: string; init?: RequestInit }> = [];
const open = async (ui: React.ReactElement, answer: (url: string) => unknown) => {
  calls.length = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(answer(url)), { status: 200 });
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(ui));
};
const button = (text: string) => Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes(text))!;
const click = (el: Element) => act(async () => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })));

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const status = { state: 'OFF', enabled: false, workerOnline: true, problems: [], senderId: 'MAFED', last7Days: {} };
const row = { id: 'm1', template: 'PAYMENT_RECEIPT', phone: '+2519****344', status: 'Failed', attempts: 4, lastError: 'HTTP_400', createdAt: '2026-12-26T10:00:00Z', canResend: true };

describe('SMS page', () => {
  it('asks before switching on', async () => {
    await open(<SmsPage />, (url) => (url.includes('/messages') ? { items: [row], totalPages: 1 } : url.includes('/switch') ? { ...status, state: 'ON', enabled: true } : status));
    expect(host.querySelector('[data-testid="sms-state"]')?.textContent).toBe('Switched off');
    expect(host.querySelectorAll('[data-testid="sms-row"]')).toHaveLength(1);
    await click(button('Switch SMS on'));
    expect(calls.some((c) => c.url.includes('/switch'))).toBe(false);
    await click(button('Yes, switch on'));
    expect(calls.find((c) => c.url.includes('/switch'))?.init?.body).toBe('{"enabled":true}');
    expect(host.querySelector('[data-testid="sms-state"]')?.textContent).toBe('On');
  });

  it('explains why a message failed', async () => {
    const failed = { ...row, lastError: 'PROVIDER_10005' };
    await open(<SmsPage />, (url) => (url.includes('/messages') ? { items: [failed], totalPages: 1 } : status));
    expect(host.querySelector('[data-testid="sms-row"]')?.textContent).toContain('No SMS left in the package');
  });

  it('cannot be switched on while a setting is missing, and names it', async () => {
    await open(<SmsPage />, (url) => (url.includes('/messages') ? { items: [], totalPages: 1 } : { ...status, state: 'NOT_SET_UP', problems: ['SMS_GATEWAY_URL is missing'] }));
    expect(button('Switch SMS on').disabled).toBe(true);
    expect(host.textContent).toContain('SMS_GATEWAY_URL is missing');
  });
});

describe('SMS in the notification preferences', () => {
  const finance = { category: 'Finance', label: 'Fees', description: '', mandatory: false, channels: ['inApp', 'email'], inApp: true, email: true, sms: false };
  it('shows the SMS choice to guardians only', async () => {
    await open(<NotificationPreferencesPanel />, () => ({ preferences: [finance], smsActive: false, updatedAt: null }));
    expect(host.querySelector('[aria-label="Fees: SMS"]')).toBeNull();
    await act(async () => root.unmount());
    host.remove();
    await open(<NotificationPreferencesPanel />, () => ({ preferences: [{ ...finance, channels: ['inApp', 'email', 'sms'] }], smsActive: false, updatedAt: null }));
    expect(host.textContent).toContain('not sending SMS at the moment');
    await click(host.querySelector('[aria-label="Fees: SMS"]')!);
    await click(button('Save preferences'));
    expect(JSON.parse(String(calls.at(-1)?.init?.body)).preferences).toEqual([{ category: 'Finance', inApp: true, email: true, sms: true }]);
  });
});
