import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { StreamChoiceCard } from '../src/components/academics/stream-choice-card';
import { BulkProgressionDialog } from '../src/components/registrar/bulk-progression-dialog';
import { invalidateClientCache } from '../src/lib/client-cache';

const streams = [{ id: 'n', name: 'Natural Science' }, { id: 's', name: 'Social Science' }];
const base = { gradeName: 'Grade 11', academicYearName: '2028/2029', streams, streamId: null as string | null, byStudent: false, canChoose: true };
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

describe('stream choice', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    invalidateClientCache('/api/v1/');
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });
  const show = async (node: React.ReactNode) => {
    await act(async () => { root.render(node); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  };
  const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;

  it('saves the stream the student picks', async () => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { sent.push(String(init.body)); return json({ data: { choice: { ...base, streamId: 's', byStudent: true } } }); }
      return json({ data: { choice: base } });
    }));
    await show(<StreamChoiceCard />);
    expect(button('Save my choice').disabled).toBe(true);
    await act(async () => { host.querySelector<HTMLInputElement>('input[value="s"]')!.click(); });
    await act(async () => { button('Save my choice').click(); });
    expect(sent).toEqual([JSON.stringify({ streamId: 's' })]);
    expect(host.textContent).toContain('You chose Social Science');
  });

  it('shows a guardian the choice without controls, and nothing when there is no choice', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: { choice: { ...base, streamId: 'n', byStudent: true, canChoose: false } } })));
    await show(<StreamChoiceCard studentId="1" />);
    expect(host.textContent).toContain('Natural Science for 2028/2029');
    expect(host.querySelector('input,button')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: { choice: null } })));
    await show(<StreamChoiceCard key="2" studentId="2" />);
    expect(host.textContent).toBe('');
  });

  it('promotes by the choices and asks the Registrar for no stream', async () => {
    const dialog = (chosen: string | null) => (
      <BulkProgressionDialog
        action="promote" sourceGradeName="Grade 10" targetGrade={{ id: 'g11', name: 'Grade 11', requiresStream: true }}
        students={[{ id: 'd1', studentName: 'A', studentCode: '1', streamId: null, streamChoice: chosen ? { streamId: chosen, academicYearId: 'y' } : null }]}
        years={[{ id: 'y', name: '2028/2029' }]} streams={streams}
        sections={[{ id: 'x', name: 'A', academicYearId: 'y', gradeId: 'g11', capacity: 40, occupied: 0 }]}
        onClose={() => undefined} onDone={() => undefined}
      />
    );
    await show(dialog(null));
    expect(host.textContent).not.toContain('Choose a stream');
    expect(host.textContent).toContain('1 not chosen yet');
    expect(button('Promote 1 student').disabled).toBe(true);
    await show(dialog('s'));
    expect(host.textContent).toContain('Social Science 1');
    expect(button('Promote 1 student').disabled).toBe(false);
  });
});
