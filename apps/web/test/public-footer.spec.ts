import { afterEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PublicFooter } from '../src/components/layout/public-footer';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
async function mount() {
  document.body.innerHTML = '<div id="app"></div>';
  root = createRoot(document.getElementById('app')!);
  await act(async () => root!.render(React.createElement(PublicFooter)));
}
afterEach(async () => {
  await act(async () => root?.unmount());
  vi.unstubAllGlobals();
});

const dialog = () => document.querySelector('dialog');
const byText = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('footer a, footer button')].find((e) => e.textContent?.trim() === text)!;

async function subscribe(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  const email = document.querySelector<HTMLInputElement>('input[type="email"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(email, 'parent@example.com');
    email.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await act(async () => byText('Subscribe').click());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  return fetchMock;
}

describe('Public footer', () => {
  it('links only to real school accounts, in a new tab', async () => {
    await mount();
    const external = [...document.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')];
    expect(external.map((a) => a.getAttribute('href'))).toEqual([
      'https://t.me/Beagoda3',
      'https://www.tiktok.com/@mafedacademy?_r=1&_t=ZS-9CT3VfMmgkw',
    ]);
    expect(external.every((a) => a.rel.includes('noopener'))).toBe(true);
  });

  it('opens the full terms and privacy policy', async () => {
    await mount();
    await act(async () => byText('Terms & Conditions').click());
    expect(dialog()?.textContent).toContain('Acceptable use');
    await act(async () => dialog()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
    expect(dialog()).toBeNull();
    await act(async () => byText('Privacy Policy').click());
    expect(dialog()?.textContent).toContain('Chapa');
  });

  it('opens the popup only after the server confirms the request was saved', async () => {
    await mount();
    const fetchMock = await subscribe(new Response(JSON.stringify({ success: true }), { status: 200 }));
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ email: 'parent@example.com', consent: true });
    expect(dialog()?.textContent).toContain('Check your inbox');
  });

  it('shows the reason and no popup when the request fails', async () => {
    await mount();
    await subscribe(new Response(JSON.stringify({ message: 'We could not send the confirmation email.' }), { status: 503 }));
    expect(dialog()).toBeNull();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('could not send the confirmation email');
  });
});
