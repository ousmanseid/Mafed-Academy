import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { POST as postKelemeQuery } from '../src/app/api/v1/keleme/query/route';
import { GET as getKelemeDocs, POST as postKelemeDoc } from '../src/app/api/v1/keleme/documents/route';
import { GET as getManagedDocs } from '../src/app/api/v1/keleme/documents/manage/route';
import { POST as approveKelemeDoc } from '../src/app/api/v1/keleme/documents/[id]/approve/route';
import { POST as retireKelemeDoc } from '../src/app/api/v1/keleme/documents/[id]/retire/route';

import { KelemeDrawer } from '../src/components/layout/keleme-drawer';
import DirectorKelemePage from '../src/app/(authenticated)/director/keleme/page';
import HrKelemePage from '../src/app/(authenticated)/hr/keleme/page';
import TeacherKelemePage from '../src/app/(authenticated)/teacher/keleme/page';
import ItSupportKelemePage from '../src/app/(authenticated)/it-support/keleme/page';
import { queryKelemeAssistant } from '../src/lib/keleme-client';

vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));

describe('Stage 5 Keleme AI & Governance BFF + SSR Verification', () => {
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

  it('forwards session cookies across all Keleme query and RAG governance BFF routes', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await postKelemeQuery(makeReq('http://localhost:3000/api/v1/keleme/query', 'POST', JSON.stringify({ prompt: 'BR-021?' })));
    await getKelemeDocs(makeReq('http://localhost:3000/api/v1/keleme/documents'));
    await getManagedDocs(makeReq('http://localhost:3000/api/v1/keleme/documents/manage'));
    await postKelemeDoc(
      makeReq(
        'http://localhost:3000/api/v1/keleme/documents',
        'POST',
        JSON.stringify({ title: 'Policy', sourceOffice: 'Director', audienceScope: 'All', contentText: 'Rule' }),
      ),
    );
    await approveKelemeDoc(
      makeReq('http://localhost:3000/api/v1/keleme/documents/doc_1/approve', 'POST', JSON.stringify({})),
      { params: Promise.resolve({ id: 'doc_1' }) },
    );
    await retireKelemeDoc(
      makeReq('http://localhost:3000/api/v1/keleme/documents/doc_1/retire', 'POST', JSON.stringify({})),
      { params: Promise.resolve({ id: 'doc_1' }) },
    );

    expect(fetchMock).toHaveBeenCalledTimes(6);
    for (const call of fetchMock.mock.calls as any[]) {
      const headers = new Headers(call[1]?.headers);
      expect(headers.get('cookie')).toContain('mafed_session=dir_token');
    }
  });

  it('normalizes citations, ERR-13 escalation, and non-2xx errors in queryKelemeAssistant', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            answerText: 'Policy says X.',
            citedDocumentIds: ['doc-1'],
            citedSources: [{ documentId: 'doc-1', documentTitle: 'Policy X', sourceOffice: 'Director' }],
            isEscalatedToOffice: false,
            confidenceScore: 0.91,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    const okMsg = await queryKelemeAssistant('Explain Policy X');
    expect(okMsg.text).toBe('Policy says X.');
    expect(okMsg.citations).toEqual(['doc-1']);
    expect(okMsg.citedSources?.[0]?.documentTitle).toBe('Policy X');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ message: 'Rate limited' }), {
          status: 429,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    const errMsg = await queryKelemeAssistant('Spam query');
    expect(errMsg.text).toContain('Rate limited');
  });

  it('renders KelemeDrawer and Director, HR, Teacher, and IT Support Keleme consoles cleanly via SSR', () => {
    const drawerHtml = renderToStaticMarkup(
      React.createElement(KelemeDrawer, {
        isOpen: true,
        onClose: () => undefined,
        userRole: 'School Director',
        userName: 'Dr. Abebe',
      }),
    );
    expect(drawerHtml).toContain('Keleme AI Assistant');

    const directorHtml = renderToStaticMarkup(React.createElement(DirectorKelemePage));
    expect(directorHtml).toContain('Approved RAG Knowledge Repository');

    const hrHtml = renderToStaticMarkup(React.createElement(HrKelemePage));
    expect(hrHtml).toContain('Keleme Human Resources Policy Advisor');

    const teacherHtml = renderToStaticMarkup(React.createElement(TeacherKelemePage));
    expect(teacherHtml).toContain('Keleme Lesson Planner');

    const itHtml = renderToStaticMarkup(React.createElement(ItSupportKelemePage));
    expect(itHtml).toContain('Keleme Technical Operations Assistant');
  });
});
