import { describe, it, expect, vi, afterEach } from 'vitest';
import { POST as appPost } from '../../src/app/api/v1/admissions/applications/route';
import { GET as statusGet } from '../../src/app/api/v1/admissions/applications/[id]/status/route';
import { GET as financeGet, POST as financePost } from '../../src/app/api/v1/finance/applications/route';
import { POST as enrollPost } from '../../src/app/api/v1/registrar/enrollments/route';
import { GET as returningGet, POST as returningPost } from '../../src/app/api/v1/students/returning/route';

describe('MAFED School Management System — End-to-End Student Workflows Proxy Suite', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('delegates Brand-New Student submission, Admission check, Finance verification & Registrar enrollment to backend', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/finance/applications')) {
        return new Response(
          JSON.stringify({ success: true, status: 'Finance Approved — Awaiting Registration', receiptNumber: 'RCT-2026-0001' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ success: true, applicationNumber: 'ADM-2026-000123', status: 'Submitted' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const submitRes = await appPost(
      new Request('http://localhost:3000/api/v1/admissions/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pathway: 'NEW', studentFullName: 'Dagmawi Girma Tadesse' }),
      }),
    );
    expect(submitRes.status).toBe(201);
    expect((await submitRes.json()).applicationNumber).toBe('ADM-2026-000123');

    const trackRes = await statusGet(
      new Request('http://localhost:3000/api/v1/admissions/applications/ADM-2026-000123/status'),
      { params: { id: 'ADM-2026-000123' } },
    );
    expect(trackRes.status).toBe(201);

    await financeGet(new Request('http://localhost:3000/api/v1/finance/applications'));
    const finRes = await financePost(
      new Request('http://localhost:3000/api/v1/finance/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationNumber: 'ADM-2026-000123', amountPaidEtb: 5750 }),
      }),
    );
    expect((await finRes.json()).receiptNumber).toBe('RCT-2026-0001');

    await enrollPost(
      new Request('http://localhost:3000/api/v1/registrar/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationNumber: 'ADM-2026-000123' }),
      }),
    );

    const urls = (fetchMock.mock.calls as any[][]).map((c) => String(c[0]));
    expect(urls).toHaveLength(5);
    expect(urls[0]).toContain('/admissions/applications');
    expect(urls[1]).toContain('/admissions/applications/ADM-2026-000123/status');
    expect(urls[4]).toContain('/registrar/enrollments');
  });

  it('delegates Returning Student re-enrollment workflows to PostgreSQL backend', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const getRes = await returningGet(new Request('http://localhost:3000/api/v1/students/returning'));
    expect(getRes.status).toBe(200);

    const postRes = await returningPost(
      new Request('http://localhost:3000/api/v1/students/returning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: 'MAFED-2025-0010', targetGrade: 'Grade 10' }),
      }),
    );
    expect(postRes.status).toBe(200);
    expect(String((fetchMock.mock.calls as any[][])[1]?.[0])).toContain('/students/returning');
  });
});
