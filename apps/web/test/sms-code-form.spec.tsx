import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { SmsCodeForm } from '../src/components/auth/sms-code-form';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

let root: Root;
let host: HTMLElement;
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const type = (id: string, value: string) =>
  act(async () => {
    const el = host.querySelector<HTMLInputElement>(`#${id}`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = () => act(async () => void host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

it('asks for a code, shows a wrong one, and opens the password page with the right one', async () => {
  const sent: any[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    sent.push([url, body]);
    if (!url.endsWith('/verify')) return new Response('{"success":true}');
    return body.code === '123456'
      ? new Response('{"token":"abc","purpose":"Recovery"}')
      : new Response('{"error":{"message":"This code is wrong or has expired."}}', { status: 400 });
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(<SmsCodeForm />));

  await type('sms-identifier', ' parent.one ');
  await submit();
  expect(sent[0]).toEqual(['/api/v1/auth/sms-code', { identifier: 'parent.one' }]);
  expect(host.textContent).toContain('Send a new code in 120 s');

  await type('sms-code', '000 000');
  await submit();
  expect(host.querySelector('[role=alert]')?.textContent).toContain('wrong or has expired');
  expect(replace).not.toHaveBeenCalled();

  await type('sms-code', '123456');
  await submit();
  expect(replace).toHaveBeenCalledWith('/activate?token=abc&mode=reset');
});
