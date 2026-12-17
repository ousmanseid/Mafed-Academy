import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MessagesWorkspace } from '../src/components/messaging/messages-workspace';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;
async function render(el: React.ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(el); });
}
async function settle(ms = 0) {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  for (let i = 0; i < 8; i++) await act(async () => { await Promise.resolve(); });
}
const sources: any[] = [];
class FakeEventSource {
  listeners: Record<string, (e: any) => void> = {};
  closed = false;
  constructor(public url: string) { sources.push(this); }
  addEventListener(type: string, fn: (e: any) => void) { this.listeners[type] = fn; }
  close() { this.closed = true; }
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null; host = null; sources.length = 0;
  vi.unstubAllGlobals();
});

const now = new Date().toISOString();
function stubApi() {
  const state = {
    conversations: [{
      id: 'c1', kind: 'Direct', subject: 'Direct message', title: 'Hana Bekele', studentContextId: null, memberCount: 2,
      others: [{ userId: 'u2', name: 'Hana Bekele', label: 'Teacher', lastReadAt: null }], unreadCount: 2,
      lastMessage: { body: 'Homework is on page 12', fromMe: false, hasAttachment: false, createdAt: now }, lastMessageAt: now,
    }],
    messages: [{ id: 'm1', senderUserId: 'u2', fromMe: false, body: 'Homework is on page 12', createdAt: now, attachments: [], seenByAll: false }],
  };
  const calls: Array<{ url: string; method: string; body?: any }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const json = (b: any) => new Response(JSON.stringify({ success: true, data: b }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.startsWith('/api/v1/messaging/conversations/c1/messages') && method === 'POST') {
      state.messages.push({ id: 'm2', senderUserId: 'me', fromMe: true, body: 'Thank you', createdAt: now, attachments: [], seenByAll: false });
      return json({ id: 'm2' });
    }
    if (url.startsWith('/api/v1/messaging/conversations/c1/messages')) {
      return json({ conversation: { id: 'c1', kind: 'Direct', subject: 'Direct message', title: 'Hana Bekele', studentContextId: null, members: [] }, hasMore: false, messages: state.messages });
    }
    if (url.startsWith('/api/v1/messaging/conversations/c1/read')) return json({ conversationId: 'c1' });
    if (url.startsWith('/api/v1/messaging/conversations')) return json(state.conversations);
    return json([]);
  }));
  return { state, calls };
}

describe('Messages page', () => {
  it('lists conversations with unread counts, opens one, marks it read and sends a reply', async () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const { calls } = stubApi();
    await render(<MessagesWorkspace />);
    await settle(20);
    expect(host!.textContent).toContain('Hana Bekele');
    expect(host!.querySelector('[aria-label="2 unread"]')).toBeTruthy();

    const item = [...host!.querySelectorAll('button')].find((b) => b.textContent?.includes('Hana Bekele'))!;
    await act(async () => { item.click(); });
    await settle(20);
    expect(host!.textContent).toContain('Homework is on page 12');
    expect(calls.some((c) => c.url === '/api/v1/messaging/conversations/c1/read' && c.method === 'POST')).toBe(true);
    expect(host!.querySelector('[aria-label="2 unread"]')).toBeNull();

    const box = host!.querySelector('textarea')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(box, 'Thank you');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const send = host!.querySelector('button[aria-label="Send"]') as HTMLButtonElement;
    await act(async () => { send.click(); });
    await settle(20);
    const post = calls.find((c) => c.method === 'POST' && c.url.endsWith('/c1/messages'));
    expect(post?.body).toEqual({ body: 'Thank you' });
    expect(host!.textContent).toContain('Thank you');
  });

  it('shows a new message that arrives while the conversation is open', async () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const { state } = stubApi();
    await render(<MessagesWorkspace />);
    await settle(20);
    const item = [...host!.querySelectorAll('button')].find((b) => b.textContent?.includes('Hana Bekele'))!;
    await act(async () => { item.click(); });
    await settle(20);
    state.messages.push({ id: 'm3', senderUserId: 'u2', fromMe: false, body: 'Bring your atlas tomorrow', createdAt: now, attachments: [], seenByAll: false });
    await act(async () => { sources.filter((s) => !s.closed).forEach((s) => s.listeners.smis_update?.({ data: JSON.stringify({ domain: 'messages' }) })); });
    await settle(350);
    expect(host!.textContent).toContain('Bring your atlas tomorrow');
  });
});
