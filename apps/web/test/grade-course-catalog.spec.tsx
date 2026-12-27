import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
const served = vi.hoisted(() => ({ rows: [] as any[] }));
vi.mock('@/lib/client-cache', () => ({
  showThenRefresh: async (_url: string, show: (body: any) => void) => {
    show(served.rows);
    return { ok: true };
  },
}));

import { GradeCourseCatalog } from '../src/components/registrar/grade-course-catalog';

const row = (id: string, name: string, extra: object = {}) => ({
  id, academicYearId: 'y1', gradeId: 'g10', subjectId: name, weeklyPeriods: 3, semester: 'Both', isActive: true, sectionId: null,
  subject: { id: name, name, code: name.toUpperCase() }, ...extra,
});
const inSectionA = { sectionId: 's1', sectionName: 'Section A' };

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLElement;
const cells = (id: string) => Array.from(host.querySelectorAll(`[data-testid="${id}"]`)).map((c) => c.textContent?.trim());

const open = async (rows: any[]) => {
  served.rows = rows;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(
    <GradeCourseCatalog
      years={[{ id: 'y1', name: '2027/2028', isCurrent: true }] as any}
      grades={[{ id: 'g10', name: 'Grade 10', gradeNumber: 10 }] as any}
      streams={[]}
      subjects={[]}
      onNotice={() => undefined}
    />,
  ));
};

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('Course settings of a grade', () => {
  it('hides a stopped section entry once the whole grade takes the course', async () => {
    await open([row('1', 'Maths'), row('2', 'Maths', { ...inSectionA, isActive: false }), row('3', 'Physics')]);
    expect(cells('catalog-row')).toHaveLength(2);
    expect(cells('catalog-scope')).toEqual(['Whole grade', 'Whole grade']);
    expect(cells('catalog-count')[0]).not.toContain('inactive');
  });

  it('keeps and labels section entries that nothing replaced', async () => {
    await open([row('1', 'Maths', inSectionA), row('2', 'Physics', { ...inSectionA, isActive: false }), row('3', 'Physics', { isActive: false })]);
    expect(cells('catalog-row')).toHaveLength(3);
    expect(cells('catalog-scope').filter((c) => c === 'Section A only')).toHaveLength(2);
  });
});
