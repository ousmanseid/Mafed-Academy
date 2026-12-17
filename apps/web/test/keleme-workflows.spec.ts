import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { POST as postKelemeQuery } from '../src/app/api/v1/keleme/query/route';
import { GET as getKelemeDocs, POST as postKelemeDoc } from '../src/app/api/v1/keleme/documents/route';
import { PUT as putKelemeDoc } from '../src/app/api/v1/keleme/documents/[id]/route';
import { GET as getDocChunks } from '../src/app/api/v1/keleme/documents/[id]/chunks/route';
import { POST as reindexDoc } from '../src/app/api/v1/keleme/documents/[id]/reindex/route';
import { GET as getManagedDocs } from '../src/app/api/v1/keleme/documents/manage/route';
import { POST as approveKelemeDoc } from '../src/app/api/v1/keleme/documents/[id]/approve/route';
import { POST as retireKelemeDoc } from '../src/app/api/v1/keleme/documents/[id]/retire/route';
import { GET as getConversations, POST as createConversation } from '../src/app/api/v1/keleme/conversations/route';
import { GET as getConversation, DELETE as deleteConversation } from '../src/app/api/v1/keleme/conversations/[id]/route';
import { POST as postFeedback } from '../src/app/api/v1/keleme/messages/[id]/feedback/route';
import { POST as postRetrievalTest } from '../src/app/api/v1/keleme/retrieval-test/route';
import { GET as getMonitoring } from '../src/app/api/v1/keleme/monitoring/route';
import { GET as getFeedback } from '../src/app/api/v1/keleme/feedback/route';
import { GET as getConfig, PUT as putConfig } from '../src/app/api/v1/keleme/config/route';
import { POST as probeConfig } from '../src/app/api/v1/keleme/config/probe/route';

import { KelemeDrawer } from '../src/components/layout/keleme-drawer';
import DirectorKelemePage from '../src/app/(authenticated)/director/keleme/page';
import HrKelemePage from '../src/app/(authenticated)/hr/keleme/page';
import TeacherKelemePage from '../src/app/(authenticated)/teacher/keleme/page';
import ItSupportKelemePage from '../src/app/(authenticated)/it-support/keleme/page';
import SuperAdminKelemePage from '../src/app/(authenticated)/admin/super/keleme/page';
import BoardKelemePage from '../src/app/(authenticated)/board/keleme/page';
import IntegrationsPage from '../src/app/(authenticated)/admin/super/integrations/page';
import { POST as postKelemeStream } from '../src/app/api/v1/keleme/query/stream/route';
import { POST as postUploadPdf } from '../src/app/api/v1/keleme/documents/upload-pdf/route';
import { POST as ingestBaselineKb } from '../src/app/api/v1/keleme/documents/ingest-baseline-kb/route';
import { GET as getPermittedTools } from '../src/app/api/v1/keleme/tools/route';
import { KelemeChatComposer, KelemeMessageExtras } from '../src/components/keleme/keleme-chat-controls';
import { KelemeGovernanceConsole } from '../src/components/keleme/keleme-governance-console';
import { KelemeMarkdownContent } from '../src/components/keleme/keleme-markdown';
import { queryKelemeAssistant, queryKelemeAssistantStream } from '../src/lib/keleme-client';

vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));

describe('Prompt 3 & Stage 5 Keleme AI, Conversations & Governance BFF + SSR Verification', () => {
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

  it('forwards session cookies across all Keleme query, conversation, RAG & management BFF routes', async () => {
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
    await putKelemeDoc(
      makeReq('http://localhost:3000/api/v1/keleme/documents/doc_1', 'PUT', JSON.stringify({ title: 'Updated' })),
      { params: Promise.resolve({ id: 'doc_1' }) },
    );
    await getDocChunks(
      makeReq('http://localhost:3000/api/v1/keleme/documents/doc_1/chunks'),
      { params: Promise.resolve({ id: 'doc_1' }) },
    );
    await reindexDoc(
      makeReq('http://localhost:3000/api/v1/keleme/documents/doc_1/reindex', 'POST', JSON.stringify({})),
      { params: Promise.resolve({ id: 'doc_1' }) },
    );
    await approveKelemeDoc(
      makeReq('http://localhost:3000/api/v1/keleme/documents/doc_1/approve', 'POST', JSON.stringify({})),
      { params: Promise.resolve({ id: 'doc_1' }) },
    );
    await retireKelemeDoc(
      makeReq('http://localhost:3000/api/v1/keleme/documents/doc_1/retire', 'POST', JSON.stringify({})),
      { params: Promise.resolve({ id: 'doc_1' }) },
    );
    await getConversations(makeReq('http://localhost:3000/api/v1/keleme/conversations'));
    await createConversation(makeReq('http://localhost:3000/api/v1/keleme/conversations', 'POST', JSON.stringify({ title: 'Test' })));
    await getConversation(
      makeReq('http://localhost:3000/api/v1/keleme/conversations/conv_1'),
      { params: Promise.resolve({ id: 'conv_1' }) },
    );
    await deleteConversation(
      makeReq('http://localhost:3000/api/v1/keleme/conversations/conv_1', 'DELETE'),
      { params: Promise.resolve({ id: 'conv_1' }) },
    );
    await postFeedback(
      makeReq('http://localhost:3000/api/v1/keleme/messages/msg_1/feedback', 'POST', JSON.stringify({ rating: 'helpful' })),
      { params: Promise.resolve({ id: 'msg_1' }) },
    );
    await postRetrievalTest(makeReq('http://localhost:3000/api/v1/keleme/retrieval-test', 'POST', JSON.stringify({ query: 'admissions' })));
    await getMonitoring(makeReq('http://localhost:3000/api/v1/keleme/monitoring?limit=25'));
    await getFeedback(makeReq('http://localhost:3000/api/v1/keleme/feedback?limit=25'));
    await getConfig(makeReq('http://localhost:3000/api/v1/keleme/config'));
    await putConfig(makeReq('http://localhost:3000/api/v1/keleme/config', 'PUT', JSON.stringify({ retentionDays: 60 })));
    await probeConfig(makeReq('http://localhost:3000/api/v1/keleme/config/probe', 'POST', JSON.stringify({})));

    expect(fetchMock).toHaveBeenCalledTimes(20);
    for (const call of fetchMock.mock.calls as any[]) {
      const headers = new Headers(call[1]?.headers);
      expect(headers.get('cookie')).toContain('mafed_session=dir_token');
    }
  });

  it('normalizes citations, ERR-13 escalation, 503 missing-provider details & retryPrompt in queryKelemeAssistant', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            messageId: 'msg-123',
            conversationId: 'conv-123',
            answerText: 'Policy says X.',
            citedDocumentIds: ['doc-1'],
            citedSources: [{ documentId: 'doc-1', documentTitle: 'Policy X', sourceOffice: 'Director' }],
            isEscalatedToOffice: false,
            confidenceScore: 0.91,
            providerMode: 'google_gemini',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    const okMsg = await queryKelemeAssistant('Explain Policy X');
    expect(okMsg.text).toBe('Policy says X.');
    expect(okMsg.messageId).toBe('msg-123');
    expect(okMsg.conversationId).toBe('conv-123');
    expect(okMsg.citations).toEqual(['doc-1']);
    expect(okMsg.citedSources?.[0]?.documentTitle).toBe('Policy X');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            code: 'KELEME_PROVIDER_NOT_CONFIGURED',
            missingEnvVars: ['KELEME_AI_API_KEY'],
            message: 'Missing KELEME_AI_API_KEY',
          }),
          {
            status: 503,
            headers: { 'content-type': 'application/json' },
          },
        ),
      ),
    );

    const errMsg = await queryKelemeAssistant('Rate test');
    expect(errMsg.error).toBe(true);
    expect(errMsg.retryPrompt).toBe('Rate test');
    expect(errMsg.text).toContain('KELEME_AI_API_KEY');
    expect(errMsg.missingEnvVars).toEqual(['KELEME_AI_API_KEY']);
  });

  it('renders KelemeDrawer and Keleme management/chat consoles cleanly via SSR without fake stubs', () => {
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
    expect(directorHtml).toContain('RAG Retrieval Sandbox Tester');

    const superHtml = renderToStaticMarkup(React.createElement(SuperAdminKelemePage));
    expect(superHtml).toContain('AI Provider Configuration');
    expect(superHtml).toContain('Response Feedback Review');

    const integrationsHtml = renderToStaticMarkup(React.createElement(IntegrationsPage));
    expect(integrationsHtml).toContain('Keleme AI Grounded Assistant');
    expect(integrationsHtml).not.toContain('not connected to a live service');

    const boardHtml = renderToStaticMarkup(React.createElement(BoardKelemePage));
    expect(boardHtml).toContain('Keleme Board Advisory');

    const hrHtml = renderToStaticMarkup(React.createElement(HrKelemePage));
    expect(hrHtml).toContain('Keleme Human Resources Policy Advisor');

    const teacherHtml = renderToStaticMarkup(React.createElement(TeacherKelemePage));
    expect(teacherHtml).toContain('Keleme Lesson Planner');

    const itHtml = renderToStaticMarkup(React.createElement(ItSupportKelemePage));
    expect(itHtml).toContain('Keleme Technical Operations Assistant');
  });

  it('proxies streaming SSE, PDF upload, baseline KB sync, and permitted tools BFF routes cleanly', async () => {
    const encoder = new TextEncoder();
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/keleme/query/stream')) {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('data: {"type":"status","detail":"Searching..."}\n\n'));
            controller.enqueue(
              encoder.encode(
                'data: {"type":"done","payload":{"answer":"Verified from DB","messageId":"m-1","conversationId":"c-1","citedSources":[],"toolsUsed":[]}}\n\n',
              ),
            );
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      }
      return new Response(JSON.stringify({ ok: true, url, method: init?.method }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchSpy);

    const streamRes = await postKelemeStream(
      new Request('http://localhost:3000/api/v1/keleme/query/stream', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer jwt-abc' },
        body: JSON.stringify({ query: 'What is my semester rank?' }),
      }),
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get('content-type')).toContain('text/event-stream');
    const sseText = await streamRes.text();
    expect(sseText).toContain('Verified from DB');

    const pdfRes = await postUploadPdf(
      new Request('http://localhost:3000/api/v1/keleme/documents/upload-pdf', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer jwt-abc' },
        body: JSON.stringify({ fileName: 'kb.pdf', fileBase64: 'JVBERi0=', sourceOffice: 'Director' }),
      }),
    );
    expect(pdfRes.status).toBe(200);

    const baselineRes = await ingestBaselineKb(
      new Request('http://localhost:3000/api/v1/keleme/documents/ingest-baseline-kb', {
        method: 'POST',
        headers: { authorization: 'Bearer jwt-abc' },
      }),
    );
    expect(baselineRes.status).toBe(200);

    const toolsRes = await getPermittedTools(
      new Request('http://localhost:3000/api/v1/keleme/tools', {
        method: 'GET',
        headers: { authorization: 'Bearer jwt-abc' },
      }),
    );
    expect(toolsRes.status).toBe(200);

    expect(fetchSpy).toHaveBeenCalledTimes(4);
    expect(fetchSpy.mock.calls.some(([u]) => String(u).endsWith('/keleme/documents/upload-pdf'))).toBe(true);
    expect(fetchSpy.mock.calls.some(([u]) => String(u).endsWith('/keleme/documents/ingest-baseline-kb'))).toBe(true);
    expect(fetchSpy.mock.calls.some(([u]) => String(u).endsWith('/keleme/tools'))).toBe(true);
  });

  it('parses status, tool, delta, and done frames in queryKelemeAssistantStream and renders live metadata UI', async () => {
    const encoder = new TextEncoder();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const sseFrames = [
          'data: {"type":"status","detail":"Checking live MAFED records..."}\n\n',
          'data: {"type":"tool","toolName":"get_student_academic_results","sourceLabel":"Student Results API"}\n\n',
          'data: {"type":"delta","text":"Your Semester 1 average is "}\n\n',
          'data: {"type":"delta","text":"91.4% (Rank 2)."}\n\n',
          `data: ${JSON.stringify({
            type: 'done',
            payload: {
              answer: 'Your Semester 1 average is 91.4% (Rank 2).',
              messageId: 'msg-live-1',
              conversationId: 'conv-live-1',
              toolsUsed: [
                {
                  toolName: 'get_student_academic_results',
                  sourceLabel: 'Student Results API',
                  office: 'Registrar',
                  ok: true,
                  latencyMs: 14,
                  scope: 'Own student record',
                  observedAt: '2026-12-15T06:00:00.000Z',
                },
              ],
              citedSources: [
                {
                  documentId: 'tool:get_student_academic_results',
                  documentTitle: 'Student Results API',
                  sourceOffice: 'LiveSystem',
                  kind: 'authorized_api',
                  chunkIndex: 0,
                  score: 1,
                },
                {
                  documentId: 'doc-exam-1',
                  documentTitle: 'Assessment & Exam Policy v1.0',
                  sourceOffice: 'Academics',
                  kind: 'policy',
                  section: 'Section 8',
                  chunkIndex: 0,
                  score: 0.91,
                },
              ],
              unresolvedNotices: ['DEC-05 pending official committee sign-off'],
            },
          })}\n\n`,
        ];

        const stream = new ReadableStream({
          start(controller) {
            for (const f of sseFrames) controller.enqueue(encoder.encode(f));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      }),
    );

    const events: string[] = [];
    const streamedTexts: string[] = [];
    const finalMsg = await queryKelemeAssistantStream('What is my semester rank?', null, (ev) => {
      events.push(ev.type);
      if (ev.type === 'delta' && ev.text) streamedTexts.push(ev.text);
    });

    expect(events).toEqual(['status', 'tool', 'delta', 'delta', 'done']);
    expect(streamedTexts[1]).toBe('Your Semester 1 average is 91.4% (Rank 2).');
    expect(finalMsg.text).toContain('91.4%');
    expect(finalMsg.toolsUsed?.[0]?.toolName).toBe('get_student_academic_results');
    expect(finalMsg.citedSources?.some((s) => s.kind === 'authorized_api')).toBe(true);
    expect(finalMsg.unresolvedNotices).toEqual(['DEC-05 pending official committee sign-off']);

    const extrasHtml = renderToStaticMarkup(
      React.createElement(KelemeMessageExtras, {
        message: finalMsg,
        onRegenerate: () => {},
      }),
    );
    expect(extrasHtml).toContain('Copy');
    expect(extrasHtml).toContain('Regenerate');
    expect(extrasHtml).toContain('Sources');
    expect(extrasHtml).toContain('Note: DEC-05 pending official committee sign-off');
    expect(extrasHtml).not.toContain('Read-Only RAG');
    expect(extrasHtml).not.toContain('Mode:');

    // Markdown rendering check (headings, bold, GFM tables, math, code blocks with copy button)
    const mdHtml = renderToStaticMarkup(
      React.createElement(KelemeMarkdownContent, {
        text: [
          '## Semester Summary',
          '',
          'Here is your **JavaScript** example and *comparison* table:',
          '',
          '| Subject | Score |',
          '| --- | --- |',
          '| Physics | 90 |',
          '',
          '```js',
          'const total = 25 * 48;',
          '```',
          '',
          'Formula: $25 \\times 48 = 1200$',
        ].join('\n'),
      }),
    );
    expect(mdHtml).toContain('Semester Summary');
    expect(mdHtml).not.toContain('## Semester Summary');
    expect(mdHtml).toContain('<strong');
    expect(mdHtml).toContain('<table');
    expect(mdHtml).toContain('Copy code');
    expect(mdHtml).toContain('const');

    // Stop-generation composer check + jargon-free KelemeDrawer check
    const stopHtml = renderToStaticMarkup(
      React.createElement(KelemeChatComposer, {
        value: 'Hi',
        onChange: () => {},
        onSend: () => {},
        onStop: () => {},
        isLoading: true,
      }),
    );
    expect(stopHtml).toContain('Stop generating');

    const drawerHtml = renderToStaticMarkup(
      React.createElement(KelemeDrawer, {
        isOpen: true,
        onClose: () => {},
        userRole: 'Public Visitor',
      }),
    );
    expect(drawerHtml).toContain('Mafed Academy Assistant');
    expect(drawerHtml).not.toContain('Read-Only RAG');
    expect(drawerHtml).not.toContain('Grounded exclusively');

    const governanceHtml = renderToStaticMarkup(
      React.createElement(KelemeGovernanceConsole, { mode: 'director' }),
    );
    expect(governanceHtml).toContain('Ingest PDF');
    expect(governanceHtml).toContain('Sync Official MAFED KB');
  });
});
