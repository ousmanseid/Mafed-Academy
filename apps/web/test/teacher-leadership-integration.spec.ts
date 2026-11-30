import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { AuthenticatedLayout, AuthenticatedUser } from '../src/components/layout/authenticated-layout';

import { GET as getTeacherOverview } from '../src/app/api/v1/teacher/overview/route';
import { GET as getTeacherAttendance } from '../src/app/api/v1/teacher/attendance/route';
import { GET as getTeacherMaterials } from '../src/app/api/v1/teacher/materials/route';
import { GET as getTeacherAttendanceRecords } from '../src/app/api/v1/teacher/attendance/records/route';
import { POST as postForgotPassword } from '../src/app/api/v1/auth/forgot-password/route';
import { GET as getDeptModeration } from '../src/app/api/v1/depthead/moderation/route';
import { GET as getGradeProbation } from '../src/app/api/v1/gradehead/probation/route';

import TeacherOverviewPage from '../src/app/(authenticated)/teacher/page';
import TeacherTimetablePage from '../src/app/(authenticated)/teacher/timetable/page';
import TeacherAttendancePage from '../src/app/(authenticated)/teacher/attendance/page';
import TeacherGradebookPage from '../src/app/(authenticated)/teacher/gradebook/page';
import TeacherAssignmentsPage from '../src/app/(authenticated)/teacher/assignments/page';
import TeacherSubmissionsPage from '../src/app/(authenticated)/teacher/submissions/page';
import TeacherLessonsPage from '../src/app/(authenticated)/teacher/lessons/page';
import TeacherStudentsPage from '../src/app/(authenticated)/teacher/students/page';
import TeacherProfilePage from '../src/app/(authenticated)/teacher/profile/page';
import TeacherKelemePage from '../src/app/(authenticated)/teacher/keleme/page';

import DeptOverviewPage from '../src/app/(authenticated)/teacher/department/page';
import DeptModerationPage from '../src/app/(authenticated)/teacher/department/moderation/page';
import DeptCurriculumPage from '../src/app/(authenticated)/teacher/department/curriculum/page';
import DeptLessonReviewsPage from '../src/app/(authenticated)/teacher/department/lesson-reviews/page';
import DeptFacultyPage from '../src/app/(authenticated)/teacher/department/faculty/page';
import DeptTimetablesPage from '../src/app/(authenticated)/teacher/department/timetables/page';
import DeptAnalyticsPage from '../src/app/(authenticated)/teacher/department/analytics/page';
import DeptDiscrepanciesPage from '../src/app/(authenticated)/teacher/department/discrepancies/page';

import GradeOverviewPage from '../src/app/(authenticated)/teacher/grade/page';
import GradeCasesPage from '../src/app/(authenticated)/teacher/grade/cases/page';
import GradeAcademicsPage from '../src/app/(authenticated)/teacher/grade/academics/page';
import GradeProbationPage from '../src/app/(authenticated)/teacher/grade/probation/page';
import GradeAttendancePage from '../src/app/(authenticated)/teacher/grade/attendance/page';
import GradeSectionsPage from '../src/app/(authenticated)/teacher/grade/sections/page';
import GradeHousesPage from '../src/app/(authenticated)/teacher/grade/houses/page';
import GradeConferencesPage from '../src/app/(authenticated)/teacher/grade/conferences/page';

vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/teacher',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe('Stage 2 Unified Teacher + Integrated DeptHead & HeadOfGrade Suite', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const makeReq = (url: string) =>
    ({
      url,
      method: 'GET',
      headers: {
        get: (key: string) => (key.toLowerCase() === 'cookie' ? 'mafed_session=t_tok' : null),
      },
      text: async () => '',
    }) as unknown as Request;

  it('forwards cookies across Stage 2 Teacher, DeptHead, and GradeHead BFF routes', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getTeacherOverview(makeReq('http://localhost:3000/api/v1/teacher/overview'));
    await getTeacherAttendance(makeReq('http://localhost:3000/api/v1/teacher/attendance'));
    await getTeacherMaterials(makeReq('http://localhost:3000/api/v1/teacher/materials'));
    await getTeacherAttendanceRecords(makeReq('http://localhost:3000/api/v1/teacher/attendance/records?sectionId=sec-1'));
    await getDeptModeration(makeReq('http://localhost:3000/api/v1/depthead/moderation'));
    await getGradeProbation(makeReq('http://localhost:3000/api/v1/gradehead/probation'));
    await postForgotPassword({
      url: 'http://localhost:3000/api/v1/auth/forgot-password',
      method: 'POST',
      headers: { get: () => null },
      text: async () => JSON.stringify({ identifier: 'teacher.dawit' }),
    } as unknown as Request);

    expect(fetchMock).toHaveBeenCalledTimes(7);
    for (const call of fetchMock.mock.calls.slice(0, 6) as any[][]) {
      const headers: Headers = call[1].headers;
      expect(headers.get('cookie')).toBe('mafed_session=t_tok');
    }
  });

  it('gates Department Head & Head of Grade navigation inside Teacher Workspace by active appointment', () => {
    const plainTeacher: AuthenticatedUser = {
      id: 'u1',
      name: 'Abebe Bikila',
      email: 'abebe@mafed.edu.et',
      actorCode: ActorCode.ACT_08,
      roleTitle: 'Teacher',
      scope: 'Grade 10 Math',
      roles: [ActorCode.ACT_08],
      appointments: [],
    };
    const plainHtml = renderToStaticMarkup(
      React.createElement(AuthenticatedLayout, { user: plainTeacher }, React.createElement('div', null, 'Body')),
    );
    expect(plainHtml).toContain('Period Attendance');
    expect(plainHtml).not.toContain('Mark Moderation Docket');
    expect(plainHtml).not.toContain('Disciplinary &amp; Pastoral Cases');

    const dualAppointedTeacher: AuthenticatedUser = {
      ...plainTeacher,
      appointments: [
        {
          id: 'apt-1',
          employeeId: 'emp-1',
          appointmentType: 'DepartmentHead',
          departmentId: 'dept-1',
          startDate: '2026-09-01',
          endDate: '2027-07-01',
          status: 'Active',
        },
        {
          id: 'apt-2',
          employeeId: 'emp-1',
          appointmentType: 'HeadOfGrade',
          gradeId: 'grade-11',
          startDate: '2026-09-01',
          endDate: '2027-07-01',
          status: 'Active',
        },
      ],
    };
    const dualHtml = renderToStaticMarkup(
      React.createElement(AuthenticatedLayout, { user: dualAppointedTeacher }, React.createElement('div', null, 'Body')),
    );
    expect(dualHtml).toContain('Period Attendance');
    expect(dualHtml).toContain('Mark Moderation Docket');
    expect(dualHtml).toContain('Disciplinary &amp; Pastoral Cases');

    // Expired appointments must revoke ACT-09 and ACT-10 UI navigation even if roles still list them
    const expiredAppointedTeacher: AuthenticatedUser = {
      ...plainTeacher,
      roles: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
      appointments: [
        {
          id: 'apt-exp-1',
          employeeId: 'emp-1',
          appointmentType: 'DepartmentHead',
          departmentId: 'dept-1',
          startDate: '2024-09-01',
          endDate: '2025-07-01',
          status: 'Active',
        },
        {
          id: 'apt-exp-2',
          employeeId: 'emp-1',
          appointmentType: 'HeadOfGrade',
          gradeId: 'grade-11',
          startDate: '2024-09-01',
          endDate: '2025-07-01',
          status: 'Active',
        },
      ],
    };
    const expiredHtml = renderToStaticMarkup(
      React.createElement(AuthenticatedLayout, { user: expiredAppointedTeacher }, React.createElement('div', null, 'Body')),
    );
    expect(expiredHtml).toContain('Period Attendance');
    expect(expiredHtml).not.toContain('Mark Moderation Docket');
    expect(expiredHtml).not.toContain('Disciplinary &amp; Pastoral Cases');
  });

  it('renders all 26 integrated Teacher, Department Head, and Head of Grade pages via SSR', () => {
    const pages = [
      TeacherOverviewPage,
      TeacherTimetablePage,
      TeacherAttendancePage,
      TeacherGradebookPage,
      TeacherAssignmentsPage,
      TeacherSubmissionsPage,
      TeacherLessonsPage,
      TeacherStudentsPage,
      TeacherProfilePage,
      TeacherKelemePage,
      DeptOverviewPage,
      DeptModerationPage,
      DeptCurriculumPage,
      DeptLessonReviewsPage,
      DeptFacultyPage,
      DeptTimetablesPage,
      DeptAnalyticsPage,
      DeptDiscrepanciesPage,
      GradeOverviewPage,
      GradeCasesPage,
      GradeAcademicsPage,
      GradeProbationPage,
      GradeAttendancePage,
      GradeSectionsPage,
      GradeHousesPage,
      GradeConferencesPage,
    ];

    for (const Page of pages) {
      const html = renderToStaticMarkup(React.createElement(Page));
      expect(html.length).toBeGreaterThan(100);
      expect(html).not.toContain('not connected to a live service');
    }
  });
});
