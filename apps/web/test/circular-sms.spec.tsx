import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ createCircular: vi.fn(async () => ({})) }));
const confirm = vi.hoisted(() => vi.fn(async () => false));
vi.mock('@/lib/use-director-store', () => ({
  useDirectorStore: () => ({ circulars: [], loading: false, error: null, createCircular: store.createCircular, publishCircular: vi.fn(), withdrawCircular: vi.fn() }),
}));
vi.mock('@/components/ui/confirm-dialog', () => ({ confirmDialog: confirm }));
vi.mock('@/lib/client-cache', () => ({ cachedJsonFetch: async () => [{ id: 'g9', name: 'Grade 9' }] }));
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import DirectorCircularsPage from '../src/app/(authenticated)/director/circulars/page';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLElement;
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;
const click = (el: Element) => act(async () => (el as HTMLElement).click());
const type = (el: Element, value: string) =>
  act(async () => {
    const proto = Object.getPrototypeOf(el);
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });

describe('Director circulars: audience and SMS', () => {
  beforeEach(async () => {
    store.createCircular.mockClear();
    confirm.mockReset();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => root.render(<DirectorCircularsPage />));
    await click(button('New circular'));
    await type(host.querySelector('form input:not([type=radio])')!, 'School closed');
    await type(host.querySelector('textarea[required]')!, 'The school is closed today.');
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  it('asks before an emergency SMS, and sends nothing when the answer is no', async () => {
    await click(host.querySelectorAll('input[type=radio]')[2]!);
    await type(host.querySelector('[aria-label="SMS text"]')!, 'The school is closed today.');
    confirm.mockResolvedValueOnce(false);
    await click(button('Publish Now'));
    expect(store.createCircular).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    await click(button('Publish Now'));
    expect(store.createCircular).toHaveBeenCalledWith(expect.objectContaining({ publishImmediately: true, sms: { mode: 'Emergency', text: 'The school is closed today.' } }));
  });

  it('needs a grade for a grade notice, and offers no SMS for staff', async () => {
    const audience = host.querySelector('#circular-audience')!;
    await type(audience, 'Grade');
    await click(button('Publish Now'));
    expect(store.createCircular).not.toHaveBeenCalled();
    await type(host.querySelector('[aria-label="Grade"]')!, 'g9');
    await click(button('Publish Now'));
    expect(store.createCircular).toHaveBeenCalledWith(expect.objectContaining({ audienceScope: 'Grade', gradeId: 'g9' }));
    expect(confirm).not.toHaveBeenCalled();
    await click(button('New circular'));
    await type(host.querySelector('#circular-audience')!, 'Role');
    expect(host.querySelector('input[type=radio]')).toBeNull();
  });
});
