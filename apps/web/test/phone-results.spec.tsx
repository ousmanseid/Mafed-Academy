import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { firstPeriod, periodFigures, PhoneResults } from '../src/components/academics/phone-results';
import type { SemesterSummary, YearCell, YearStudentRow } from '../src/components/academics/year-results-table';
import {
  ADMIN_NAV_ITEMS, ADMISSIONS_NAV_ITEMS, BOARD_NAV_ITEMS, DEPT_HEAD_NAV_ITEMS, DIRECTOR_NAV_ITEMS, FINANCE_NAV_ITEMS, FORMER_STUDENT_NAV_ITEMS, GRADE_HEAD_NAV_ITEMS, HR_NAV_ITEMS,
  IT_SUPPORT_NAV_ITEMS, PARENT_NAV_ITEMS, REGISTRAR_NAV_ITEMS, STUDENT_NAV_ITEMS, SUPER_ADMIN_NAV_ITEMS, TEACHER_NAV_ITEMS, type NavItem,
} from '../src/components/layout/authenticated-layout';
import { PhoneTabBar, phoneTabs } from '../src/components/layout/phone-tab-bar';

const sem = (over: Partial<SemesterSummary> = {}): SemesterSummary => ({ total: 160, average: 80, subjects: 2, entered: 2, complete: true, gradeRank: 3, sectionRank: 1, rankedGradeCount: 90, rankedSectionCount: 30, includesPreviousSchool: false, ...over });
const empty = sem({ total: null, average: null, entered: 0, complete: false, gradeRank: null, sectionRank: null });
const cell = (value: number | null, parts = true): YearCell => ({ value, state: value === null ? 'missing' : 'published', origin: value === null ? null : 'mafed', components: parts && value !== null ? { test: 18, assignment: 17, finalExam: 45, finalExamMax: 60 } : null });
const row = (over: Partial<YearStudentRow> = {}): YearStudentRow => ({
  enrollmentId: 'e', studentId: 's', studentCode: 'MFD', studentName: 'Selam', sectionId: null, sectionName: 'A',
  subjects: [{ subjectId: 'm', s1: cell(80), s2: cell(null), average: null }], semester1: sem(), semester2: empty,
  yearly: { total: null, average: null, complete: false, gradeRank: null, sectionRank: null }, ...over,
});

describe('results on a phone', () => {
  it('opens on the newest results and puts the answer before the subjects', () => {
    expect(firstPeriod(row())).toBe('s1');
    expect(firstPeriod(row({ semester2: sem({ entered: 1, complete: false }) }))).toBe('s2');
    const yearly = { total: 170, average: 85, complete: true, gradeRank: 2, sectionRank: 1, rankedGradeCount: 90, rankedSectionCount: 30 };
    expect(firstPeriod(row({ yearly }))).toBe('year');
    const html = renderToStaticMarkup(<PhoneResults row={row()} subjects={[{ subjectId: 'm', code: 'MATH', name: 'Mathematics' }]} sectionSize={30} gradeSize={90} />);
    for (const text of ['80', '1 of 30', '3 of 90', 'Mathematics', 'Test', 'Assignment', 'Final']) expect(html).toContain(text);
    expect(html.indexOf('Section rank')).toBeLessThan(html.indexOf('Mathematics'));
  });

  it('never shows an average of an unfinished semester and keeps the previous school as reported', () => {
    expect(periodFigures(row({ semester1: sem({ average: 77, entered: 1, complete: false }) }), 's1', 30, 90)).toMatchObject({ average: null, total: null, waiting: '1 of 2 subjects have a mark' });
    const prev = sem({ includesPreviousSchool: true, previousSchool: { schoolName: 'Hawassa School', total: 700, maxTotal: 900, average: 77.8, rank: '4 / 50' } });
    expect(periodFigures(row({ semester1: prev }), 's1', 30, 90)).toMatchObject({ average: '77.8', total: '700 / 900', section: '4 / 50', grade: null });
  });
});

describe('the bar at the bottom of a phone', () => {
  const menus: Array<[string, NavItem[]]> = [
    ['ACT-01', SUPER_ADMIN_NAV_ITEMS], ['ACT-02', ADMIN_NAV_ITEMS], ['ACT-03', DIRECTOR_NAV_ITEMS], ['ACT-04', REGISTRAR_NAV_ITEMS], ['ACT-05', ADMISSIONS_NAV_ITEMS], ['ACT-06', HR_NAV_ITEMS],
    ['ACT-07', FINANCE_NAV_ITEMS], ['ACT-08', TEACHER_NAV_ITEMS], ['ACT-11', STUDENT_NAV_ITEMS], ['ACT-12', PARENT_NAV_ITEMS], ['ACT-14', IT_SUPPORT_NAV_ITEMS], ['ACT-15', BOARD_NAV_ITEMS],
  ];
  const hrefs = (items: NavItem[]) => items.map((i) => i.href);
  const labels = (...args: Parameters<typeof phoneTabs>) => phoneTabs(...args)?.map((t) => t.label);

  it.each(menus)('gives %s Home and three pages of its own menu', (actor, menu) => {
    const tabs = phoneTabs(actor, null, hrefs(menu))!;
    expect(tabs).toHaveLength(4);
    expect(tabs[0]!.href).toBe(menu[0]!.href);
  });

  it('follows the appointment of a teacher, the status of a student, and the menu of the reader', () => {
    expect(labels('ACT-08', null, hrefs([...TEACHER_NAV_ITEMS, ...DEPT_HEAD_NAV_ITEMS]))).toEqual(['Home', 'Attendance', 'Gradebook', 'Department']);
    expect(labels('ACT-08', null, hrefs([...TEACHER_NAV_ITEMS, ...DEPT_HEAD_NAV_ITEMS, ...GRADE_HEAD_NAV_ITEMS]))).toEqual(['Home', 'Attendance', 'Department', 'My grade']);
    // An appointment that ended takes its page away again.
    expect(labels('ACT-09', null, hrefs(TEACHER_NAV_ITEMS))).toEqual(['Home', 'Attendance', 'Gradebook', 'Timetable']);
    expect(labels('ACT-11', 'Graduated', hrefs(FORMER_STUDENT_NAV_ITEMS))).toEqual(['Home', 'Results', 'Fees', 'Documents']);
    expect(labels('ACT-04', null, ['/registrar', '/registrar/students'])).toEqual(['Home', 'Students']);
    expect(phoneTabs('ACT-13', null, ['/applicant'])).toBeNull();
  });

  it('marks the open page', () => {
    const bar = (pathname: string) => renderToStaticMarkup(<PhoneTabBar tabs={phoneTabs('ACT-11', null, hrefs(STUDENT_NAV_ITEMS))!} pathname={pathname} menuOpen={false} onMore={() => undefined} />);
    expect(bar('/student/results').match(/aria-current="page"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*aria-current="page"/)?.slice(1).find(Boolean)).toBe('/student/results');
    expect(bar('/student/attendance')).not.toContain('aria-current');
  });
});
