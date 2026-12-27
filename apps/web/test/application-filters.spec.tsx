import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ApplicationFilterBar, useApplicationList } from '../src/components/admission/application-filters';
import { invalidateClientCache } from '../src/lib/client-cache';
import { readable } from '../src/lib/display-text';

vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
let urls: string[];

const app = (n: number, status = 'Submitted') => ({ id: `a${n}`, applicationNumber: `APP-${n}`, studentName: `Student ${n}`, status });
function serve(newest: number) {
  urls = [];
  vi.stubGlobal('fetch', async (input: any) => {
    const url = String(input?.url ?? input);
    urls.push(url);
    const rows = url.includes('status=') ? [app(9001, 'Rejected')] : Array.from({ length: newest }, (_, i) => app(i, i === 1 ? 'Rejected' : 'Submitted'));
    return new Response(JSON.stringify({ data: rows }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
}
function Page() {
  const list = useApplicationList();
  return (
    <>
      <ApplicationFilterBar list={list} />
      <output>{list.rows.map((r) => r.applicationNumber).join(',')}</output>
      <b>{list.all.length}</b>
    </>
  );
}
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
async function chooseRejected() {
  const select = [...host.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'Rejected'))!;
  await act(async () => {
    select.value = 'Rejected';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await flush();
}

beforeEach(() => {
  invalidateClientCache('/api/v1/admissions/');
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('filters the loaded rows while they are complete, without asking the server again', async () => {
  serve(3);
  await act(async () => root.render(<Page />));
  await flush();
  await chooseRejected();
  expect(host.querySelector('output')!.textContent).toBe('APP-1');
  expect(urls).toHaveLength(1);
});

it('asks the server once the list is cut off, so older applications are found, and keeps the full list for figures', async () => {
  serve(250);
  await act(async () => root.render(<Page />));
  await flush();
  await chooseRejected();
  expect(urls.at(-1)).toContain('status=Rejected');
  expect(host.querySelector('output')!.textContent).toBe('APP-9001');
  expect(host.querySelector('b')!.textContent).toBe('250');
});

it('shows stored values as plain words', () => {
  expect(readable('OfferAccepted')).toBe('Offer accepted');
  expect(readable('PENDING')).toBe('Pending');
});
