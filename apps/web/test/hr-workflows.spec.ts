import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { GET as getOverview } from '../src/app/api/v1/hr/overview/route';
import { GET as getContracts, POST as postContract } from '../src/app/api/v1/hr/contracts/route';
import { GET as getVacancies, POST as postVacancy } from '../src/app/api/v1/hr/vacancies/route';
import { GET as getCredentials, POST as postCredential } from '../src/app/api/v1/hr/credentials/route';
import { POST as postApplicationAction } from '../src/app/api/v1/hr/applications/[id]/[action]/route';
import { POST as postLeaveDecision } from '../src/app/api/v1/hr/leaves/[id]/decision/route';
import { GET as getProfile, PUT as putProfile } from '../src/app/api/v1/hr/profile/route';
import { POST as postExistingTeacher } from '../src/app/api/v1/hr/teachers/existing/route';
import { GET as getPublicVacancies } from '../src/app/api/v1/public/vacancies/route';
import { GET as getPublicTracker } from '../src/app/api/v1/public/vacancies/track/route';
import { POST as postPublicLookup } from '../src/app/api/v1/public/vacancies/track/lookup/route';
import { POST as assignDeptTeacher } from '../src/app/api/v1/depthead/assignments/route';
import { GET as downloadSignedFile } from '../src/app/api/v1/files/[id]/download/route';

import HrDashboardPage from '../src/app/(authenticated)/hr/page';
import HrEmployeesPage from '../src/app/(authenticated)/hr/employees/page';
import HrVacanciesPage from '../src/app/(authenticated)/hr/vacancies/page';
import HrCandidatesPage from '../src/app/(authenticated)/hr/candidates/page';
import HrHiringPage from '../src/app/(authenticated)/hr/hiring/page';
import HrContractsPage from '../src/app/(authenticated)/hr/contracts/page';
import HrLeavesPage from '../src/app/(authenticated)/hr/leaves/page';
import HrCredentialsPage from '../src/app/(authenticated)/hr/credentials/page';
import HrProfilePage from '../src/app/(authenticated)/hr/profile/page';
import HrKelemePage from '../src/app/(authenticated)/hr/keleme/page';
import PublicVacancyApplicationPage from '../src/app/(public)/vacancies/[id]/page';
import PublicVacancyTrackPage from '../src/app/(public)/vacancies/track/page';

vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'vac-1' }),
  useSearchParams: () => new URLSearchParams(''),
}));

describe('Stage 1 HR Workflows BFF & SSR Verification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const makeReq = (url: string, method = 'GET', body?: string) =>
    ({
      url,
      method,
      headers: {
        get: (key: string) => {
          if (key.toLowerCase() === 'cookie') return 'mafed_session=hr_token_1';
          if (key.toLowerCase() === 'content-type') return 'application/json';
          return null;
        },
      },
      text: async () => body ?? '',
      json: async () => (body ? JSON.parse(body) : {}),
    }) as unknown as Request;

  it('forwards cookies across HR BFF routes and validates application actions', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getOverview(makeReq('http://localhost:3000/api/v1/hr/overview'));
    await getContracts(makeReq('http://localhost:3000/api/v1/hr/contracts?status=Active'));
    await postContract(
      makeReq('http://localhost:3000/api/v1/hr/contracts', 'POST', JSON.stringify({ salaryEtb: 25000 })),
    );
    await getVacancies(makeReq('http://localhost:3000/api/v1/hr/vacancies'));
    await postVacancy(
      makeReq('http://localhost:3000/api/v1/hr/vacancies', 'POST', JSON.stringify({ title: 'Physics Teacher' })),
    );
    await getCredentials(makeReq('http://localhost:3000/api/v1/hr/credentials'));
    await postCredential(
      makeReq('http://localhost:3000/api/v1/hr/credentials', 'POST', JSON.stringify({ qualificationName: 'M.Sc.' })),
    );
    await postApplicationAction(
      makeReq('http://localhost:3000/api/v1/hr/applications/app_1/shortlist', 'POST', '{}'),
      { params: { id: 'app_1', action: 'shortlist' } },
    );
    await postApplicationAction(
      makeReq(
        'http://localhost:3000/api/v1/hr/applications/app_1/status',
        'POST',
        JSON.stringify({ status: 'OnHold' }),
      ),
      { params: { id: 'app_1', action: 'status' } },
    );
    await postApplicationAction(
      makeReq(
        'http://localhost:3000/api/v1/hr/applications/app_1/communicate',
        'POST',
        JSON.stringify({ subject: 'Interview Note', message: 'Please confirm timing.' }),
      ),
      { params: { id: 'app_1', action: 'communicate' } },
    );
    await postApplicationAction(
      makeReq('http://localhost:3000/api/v1/hr/applications/app_1/resend-notification', 'POST', '{}'),
      { params: { id: 'app_1', action: 'resend-notification' } },
    );
    await postLeaveDecision(
      makeReq('http://localhost:3000/api/v1/hr/leaves/lv_1/decision', 'POST', JSON.stringify({ decision: 'Approved' })),
      { params: { id: 'lv_1' } },
    );
    await getProfile(makeReq('http://localhost:3000/api/v1/hr/profile'));
    await putProfile(
      makeReq('http://localhost:3000/api/v1/hr/profile', 'PUT', JSON.stringify({ phone: '+251911000000' })),
    );
    await postExistingTeacher(
      makeReq('http://localhost:3000/api/v1/hr/teachers/existing', 'POST', JSON.stringify({ firstName: 'Hanna' })),
    );
    await assignDeptTeacher(
      makeReq('http://localhost:3000/api/v1/depthead/assignments', 'POST', JSON.stringify({ subjectId: 'sub_1' })),
    );
    await getPublicVacancies(makeReq('http://localhost:3000/api/v1/public/vacancies'));
    await getPublicTracker(makeReq('http://localhost:3000/api/v1/public/vacancies/track?token=abc'));
    await postPublicLookup(
      makeReq(
        'http://localhost:3000/api/v1/public/vacancies/track/lookup',
        'POST',
        JSON.stringify({ email: 'dawit@example.com', applicationCode: 'REC-2026-0001' }),
      ),
    );

    const invalidActionRes = await postApplicationAction(
      makeReq('http://localhost:3000/api/v1/hr/applications/app_1/delete', 'POST', '{}'),
      { params: { id: 'app_1', action: 'delete' } },
    );
    expect(invalidActionRes.status).toBe(400);

    expect(fetchMock).toHaveBeenCalledTimes(19);
    for (const call of fetchMock.mock.calls as any[][]) {
      const headers: Headers = call[1].headers;
      expect(headers.get('cookie')).toBe('mafed_session=hr_token_1');
    }
  });

  it('streams binary PDF/image bytes across /api/v1/files/[id]/download BFF route', async () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const fetchMock = vi.fn(async () =>
      new Response(pdfBytes, {
        status: 200,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="degree.pdf"',
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await downloadSignedFile(
      makeReq('http://localhost:3000/api/v1/files/file_1/download?token=abc&expires=9999999'),
      { params: Promise.resolve({ id: 'file_1' }) },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="degree.pdf"');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(pdfBytes);
  });

  it('renders all HR App Router pages cleanly without mock phrases or hardcoded stats', () => {
    const pages = [
      HrDashboardPage,
      HrEmployeesPage,
      HrVacanciesPage,
      HrCandidatesPage,
      HrHiringPage,
      HrContractsPage,
      HrLeavesPage,
      HrCredentialsPage,
      HrProfilePage,
      HrKelemePage,
      PublicVacancyApplicationPage,
      PublicVacancyTrackPage,
    ];

    for (const Page of pages) {
      const html = renderToStaticMarkup(React.createElement(Page));
      expect(html.length).toBeGreaterThan(100);
      expect(html).not.toContain('not connected to a live service');
      expect(html).not.toContain('100% Tax Compliant');
      expect(html).not.toContain('78 staff');
      expect(html).not.toContain('7th Year of Service');
    }
  });
});
