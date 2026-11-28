import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { GET as getOverview } from '../src/app/api/v1/director/overview/route';
import { GET as getAnalytics } from '../src/app/api/v1/director/analytics/route';
import { GET as getAppeals } from '../src/app/api/v1/director/appeals/route';
import { POST as decideHiring } from '../src/app/api/v1/director/appeals/hiring/[id]/route';
import { POST as decideAppointment } from '../src/app/api/v1/director/appointments/[id]/[action]/route';
import { PUT as putCurriculum } from '../src/app/api/v1/director/curriculum/route';

import DirectorOverviewPage from '../src/app/(authenticated)/director/page';
import DirectorAppealsPage from '../src/app/(authenticated)/director/appeals/page';
import DirectorAppointmentsPage from '../src/app/(authenticated)/director/appointments/page';
import DirectorAnalyticsPage from '../src/app/(authenticated)/director/analytics/page';
import DirectorCurriculumPage from '../src/app/(authenticated)/director/curriculum/page';
import DirectorFacultyPage from '../src/app/(authenticated)/director/faculty/page';
import DirectorCircularsPage from '../src/app/(authenticated)/director/circulars/page';
import DirectorRequestsPage from '../src/app/(authenticated)/director/requests/page';
import DirectorKelemePage from '../src/app/(authenticated)/director/keleme/page';
import DirectorProfilePage from '../src/app/(authenticated)/director/profile/page';

vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));

describe('Stage 3 School Director BFF & SSR Verification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const makeReq = (url: string, method = 'GET', body?: string) =>
    ({
      url,
      method,
      headers: {
        get: (key: string) => {
          if (key.toLowerCase() === 'cookie') return 'mafed_session=dir_token';
          if (key.toLowerCase() === 'content-type') return 'application/json';
          return null;
        },
      },
      text: async () => body ?? '',
    }) as unknown as Request;

  it('forwards session cookies across Director BFF endpoints and validates appointment actions', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getOverview(makeReq('http://localhost:3000/api/v1/director/overview'));
    await getAnalytics(makeReq('http://localhost:3000/api/v1/director/analytics'));
    await getAppeals(makeReq('http://localhost:3000/api/v1/director/appeals'));
    await decideHiring(
      makeReq('http://localhost:3000/api/v1/director/appeals/hiring/app_1', 'POST', JSON.stringify({ decision: 'Approved' })),
      { params: { id: 'app_1' } },
    );
    await decideAppointment(
      makeReq('http://localhost:3000/api/v1/director/appointments/apt_1/activate', 'POST', '{}'),
      { params: { id: 'apt_1', action: 'activate' } },
    );
    await putCurriculum(
      makeReq('http://localhost:3000/api/v1/director/curriculum', 'PUT', JSON.stringify({ passingScorePercentage: 55 })),
    );

    const badActionRes = await decideAppointment(
      makeReq('http://localhost:3000/api/v1/director/appointments/apt_1/drop', 'POST', '{}'),
      { params: { id: 'apt_1', action: 'drop' } },
    );
    expect(badActionRes.status).toBe(400);

    expect(fetchMock).toHaveBeenCalledTimes(6);
    for (const call of fetchMock.mock.calls as any[][]) {
      const headers: Headers = call[1].headers;
      expect(headers.get('cookie')).toBe('mafed_session=dir_token');
    }
  });

  it('renders all 10 School Director pages via SSR cleanly', () => {
    const pages = [
      DirectorOverviewPage,
      DirectorAppealsPage,
      DirectorAppointmentsPage,
      DirectorAnalyticsPage,
      DirectorCurriculumPage,
      DirectorFacultyPage,
      DirectorCircularsPage,
      DirectorRequestsPage,
      DirectorKelemePage,
      DirectorProfilePage,
    ];

    for (const Page of pages) {
      const html = renderToStaticMarkup(React.createElement(Page));
      expect(html.length).toBeGreaterThan(100);
      expect(html).not.toContain('not connected to a live service');
    }
  });
});
