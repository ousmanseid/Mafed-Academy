import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { entryState, SemesterMarkEntry } from '../src/components/registrar/semester-mark-entry';

const grades = [9, 10, 11, 12].map((n) => ({ id: `g${n}`, name: `Grade ${n}` }));
const window_ = (over: object) => ({ category: 'test' as const, label: 'Test', opensAt: '2027-01-01T00:00:00Z', closesAt: '2027-01-20T00:00:00Z', isActive: true, state: 'open' as const, open: true, reason: null, ...over });
const entry = (gradeId: string, over: object = {}) => ({ id: `e-${gradeId}`, gradeId, semester: 'Semester 1', status: 'Active', entryWindows: [window_({})], ...over });

describe('mark entry of a semester', () => {
  it('lists every grade with its state, an All grades box, and asks for no name', () => {
    const html = renderToStaticMarkup(<SemesterMarkEntry academicYearId="y" yearName="2026/2027" grades={grades} entries={[entry('g9')]} onChanged={() => undefined} />);
    for (const text of ['All grades', 'Grade 9', 'Grade 12', 'Open until 20 Jan 2027', 'Not opened yet', 'First day', 'Last day']) expect(html).toContain(text);
    expect(html).not.toMatch(/type="text"|Name/);
  });

  it('shows what is open, planned, closed or not opened', () => {
    expect(entryState([entry('g9')], 'g9', 'Semester 1')).toMatchObject({ state: 'open', text: expect.stringContaining('20 Jan 2027') });
    expect(entryState([entry('g9')], 'g9', 'Semester 2').state).toBe('none');
    expect(entryState([entry('g9', { entryWindows: [window_({ open: false, state: 'not_started' })] })], 'g9', 'Semester 1').state).toBe('scheduled');
    expect(entryState([entry('g9', { entryWindows: [window_({ open: false, state: 'inactive' })] })], 'g9', 'Semester 1').state).toBe('ended');
    expect(entryState([entry('g9', { status: 'Closed', entryWindows: [] })], 'g9', 'Semester 1').state).toBe('ended');
  });
});
