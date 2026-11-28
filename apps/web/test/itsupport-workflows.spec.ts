import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { GET as getOverview } from '../src/app/api/v1/itsupport/overview/route';
import { GET as getNetwork, POST as postNetwork } from '../src/app/api/v1/itsupport/network/route';
import { GET as getHardware } from '../src/app/api/v1/itsupport/hardware/route';
import { GET as getSoftware } from '../src/app/api/v1/itsupport/software/route';
import { GET as getTelemetry } from '../src/app/api/v1/itsupport/telemetry/route';
import { PATCH as patchTicket } from '../src/app/api/v1/itsupport/tickets/[id]/route';

import ItOverviewPage from '../src/app/(authenticated)/it-support/page';
import ItTicketsPage from '../src/app/(authenticated)/it-support/tickets/page';
import ItWorkstationsPage from '../src/app/(authenticated)/it-support/workstations/page';
import ItNetworkPage from '../src/app/(authenticated)/it-support/network/page';
import ItPasswordsPage from '../src/app/(authenticated)/it-support/passwords/page';
import ItHardwarePage from '../src/app/(authenticated)/it-support/hardware/page';
import ItSoftwarePage from '../src/app/(authenticated)/it-support/software/page';
import ItTelemetryPage from '../src/app/(authenticated)/it-support/telemetry/page';
import ItKelemePage from '../src/app/(authenticated)/it-support/keleme/page';
import ItProfilePage from '../src/app/(authenticated)/it-support/profile/page';

vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));

describe('Stage 4 IT Support BFF & SSR Verification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const makeReq = (url: string, method = 'GET', body?: string) =>
    ({
      url,
      method,
      headers: {
        get: (key: string) => {
          if (key.toLowerCase() === 'cookie') return 'mafed_session=it_token';
          if (key.toLowerCase() === 'content-type') return 'application/json';
          return null;
        },
      },
      text: async () => body ?? '',
    }) as unknown as Request;

  it('forwards session cookies across all IT Support BFF routes', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getOverview(makeReq('http://localhost:3000/api/v1/itsupport/overview'));
    await getNetwork(makeReq('http://localhost:3000/api/v1/itsupport/network'));
    await postNetwork(
      makeReq('http://localhost:3000/api/v1/itsupport/network', 'POST', JSON.stringify({ apCode: 'AP-1' })),
    );
    await getHardware(makeReq('http://localhost:3000/api/v1/itsupport/hardware'));
    await getSoftware(makeReq('http://localhost:3000/api/v1/itsupport/software'));
    await getTelemetry(makeReq('http://localhost:3000/api/v1/itsupport/telemetry'));
    await patchTicket(
      makeReq('http://localhost:3000/api/v1/itsupport/tickets/tkt_1', 'PATCH', JSON.stringify({ status: 'Resolved' })),
      { params: { id: 'tkt_1' } },
    );

    expect(fetchMock).toHaveBeenCalledTimes(7);
    for (const call of fetchMock.mock.calls as any[][]) {
      const headers: Headers = call[1].headers;
      expect(headers.get('cookie')).toBe('mafed_session=it_token');
    }
  });

  it('renders all 10 IT Support pages via SSR cleanly without fake metrics', () => {
    const pages = [
      ItOverviewPage,
      ItTicketsPage,
      ItWorkstationsPage,
      ItNetworkPage,
      ItPasswordsPage,
      ItHardwarePage,
      ItSoftwarePage,
      ItTelemetryPage,
      ItKelemePage,
      ItProfilePage,
    ];

    for (const Page of pages) {
      const html = renderToStaticMarkup(React.createElement(Page));
      expect(html.length).toBeGreaterThan(100);
      expect(html).not.toContain('not connected to a live service');
    }
  });
});
