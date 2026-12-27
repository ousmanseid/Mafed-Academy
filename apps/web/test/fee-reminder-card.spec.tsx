import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeeReminderCard } from '../src/components/finance/fee-reminder-card';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const answer = vi.hoisted(() => ({ value: false, asked: [] as any[] }));
vi.mock('@/components/ui/confirm-dialog', () => ({
  confirmDialog: async (o: any) => {
    answer.asked.push(o);
    return answer.value;
  },
}));

let root: Root;
let host: HTMLElement;
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const status = {
  enabled: false, dueCount: 1, overdueCount: 1, withoutGuardianCount: 1, lastSentAt: null,
  due: [{ studentEnrollmentId: 'e1', studentCode: 'S/1', studentName: 'Hana T', grade: 'Grade 10', unpaidEtb: 600, firstDueDate: '2026-12-01', overdue: true, guardianInformed: false }],
};

describe('fee reminder card', () => {
  it('shows who would be contacted and asks before switching on', async () => {
    const posts: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') posts.push(`${url} ${init.body}`);
      return new Response(JSON.stringify(init?.method === 'POST' ? { ...status, enabled: true } : status), { status: 200 });
    });
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => root.render(<FeeReminderCard />));
    const button = (text: string) => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === text)!;
    const click = (text: string) => act(async () => void button(text).dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const state = () => host.querySelector('[data-testid="fee-reminder-state"]')?.textContent;

    expect(state()).toBe('Off');
    await click('Show the list');
    expect(host.querySelector('[data-testid="fee-reminder-row"]')?.textContent).toContain('Student only');
    await click('Switch on');
    expect(answer.asked[0].message).toContain('1 student');
    expect(posts).toEqual([]);
    answer.value = true;
    await click('Switch on');
    expect(posts).toEqual(['/api/v1/finance/billing/reminders/switch {"enabled":true}']);
    expect(state()).toBe('On');
  });
});
