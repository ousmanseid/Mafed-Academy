import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AcademicStructurePanel } from '../src/components/registrar/academic-structure-panel';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const year = (code: string, startDate: string, isCurrent = false) => ({ id: code, code, name: code.replace('-', '/'), startDate, endDate: startDate, status: 'Active', isCurrent, terms: [] });
const plan = { canDelete: true, reasons: [], sections: 1, courses: 52, students: [{ studentCode: 'M/1', studentName: 'Sara Ali', from: 'Grade 11', backTo: 'Grade 10', backToYear: '2150/2151' }] };

let root: Root;
async function open(answer: unknown) {
  const calls: string[] = [];
  const notice = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    return new Response(JSON.stringify({ success: true, data: answer }), { status: 200 });
  }));
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <AcademicStructurePanel
        years={[year('2001-2002', '2001-09-01'), year('2150-2151', '2150-09-01', true), year('2151-2152', '2151-09-01')] as any}
        grades={[]} sections={[]} streams={[]} departments={[]} subjects={[]} curricula={[]} onRefresh={async () => {}} onNotice={notice}
      />,
    ),
  );
  return { calls, notice };
}
const buttons = (text: string) => [...document.querySelectorAll('button')].filter((b) => b.textContent!.trim() === text);
const dialog = () => document.querySelector('[data-testid="app-dialog"]');
const click = async (text: string) => {
  await act(async () => buttons(text)[0]!.click());
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });

describe('deleting an academic year', () => {
  it('is offered only for a future year that is not current, and only after its code is typed', async () => {
    const { calls, notice } = await open(plan);
    expect(buttons('Delete')).toHaveLength(1);
    const type = async (text: string) => {
      await click('Delete');
      expect(dialog()!.textContent).toContain('Sara Ali (M/1): Grade 11 → Grade 10, 2150/2151');
      const field = dialog()!.querySelector('input')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await click('Delete year');
      expect(dialog()).toBeNull();
    };
    await type('2150-2151');
    expect(calls.some((c) => c.startsWith('DELETE'))).toBe(false);
    await type('2151-2152');
    expect(calls).toContain('DELETE /api/v1/academics/years/2151-2152?students=1');
    expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('was deleted'));
  });
  it('explains a refusal and sends nothing', async () => {
    const { calls } = await open({ ...plan, canDelete: false, reasons: ['It already holds 132 marks.'] });
    await click('Delete');
    expect(dialog()!.textContent).toContain('132 marks');
    await click('OK');
    expect(calls.some((c) => c.startsWith('DELETE'))).toBe(false);
  });
});
