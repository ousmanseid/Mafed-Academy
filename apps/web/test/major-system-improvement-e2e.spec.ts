import { describe, it, expect, vi, afterEach } from 'vitest';
import { POST as appPost, PATCH as appPatch, GET as appGet } from '../src/app/api/v1/admissions/applications/route';
import { POST as financeAppPost, GET as financeAppGet } from '../src/app/api/v1/finance/applications/route';
import { POST as enrollPost, GET as enrollGet } from '../src/app/api/v1/registrar/enrollments/route';
import { POST as loginPost } from '../src/app/api/v1/auth/login/route';
import { GET as studentMeGet } from '../src/app/api/v1/students/me/route';
import { NextRequest } from 'next/server';
import { ActorCode } from '@mafed/shared';
import { getCurriculumSubjectsForGrade } from '../src/lib/curriculum-subjects';

describe('Major System Improvement: Admission, Finance, Registrar & Student BFF Integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('delegates curriculum lookup strictly without hardcoded fake subjects in client helpers', () => {
    expect(getCurriculumSubjectsForGrade('Grade 9', 'Foundation Secondary')).toEqual([]);
  });

  it('proxies full admissions -> finance -> registrar -> student login chain to NestJS backend', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/auth/login')) {
        return new Response(
          JSON.stringify({
            user: {
              id: 'usr-amanuel',
              username: 'student.amanuel',
              actorCode: ActorCode.ACT_11,
              dashboardUrl: '/student',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/students/me')) {
        return new Response(
          JSON.stringify({
            profile: {
              studentIdNumber: 'MAFED-2026-0007',
              fullName: 'Amanuel Kebede Tadesse',
              grade: 'Grade 9',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          applicationNumber: 'ADM-2026-000777',
          receiptNumber: 'RCT-2026-00077',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const submitRes = await appPost(
      new Request('http://localhost:3000/api/v1/admissions/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pathway: 'NEW', applicantEmail: 'kebede.tadesse@gmail.com' }),
      }),
    );
    expect(submitRes.status).toBe(201);
    expect((await submitRes.json()).applicationNumber).toBe('ADM-2026-000777');

    await appGet(new Request('http://localhost:3000/api/v1/admissions/applications'));
    await appPatch(
      new Request('http://localhost:3000/api/v1/admissions/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationNumber: 'ADM-2026-000777', decision: 'APPROVE_TO_FINANCE' }),
      }),
    );

    await financeAppGet(new Request('http://localhost:3000/api/v1/finance/applications'));
    await financeAppPost(
      new Request('http://localhost:3000/api/v1/finance/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationNumber: 'ADM-2026-000777', amountPaidEtb: 5750 }),
      }),
    );

    await enrollGet(new Request('http://localhost:3000/api/v1/registrar/enrollments'));
    await enrollPost(
      new Request('http://localhost:3000/api/v1/registrar/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationNumber: 'ADM-2026-000777', confirmedSection: 'Section 9-A' }),
      }),
    );

    const loginRes = await loginPost(
      new Request('http://localhost:3000/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'student.amanuel', password: 'Activated!User2026' }),
      }),
    );
    expect((await loginRes.json()).user.actorCode).toBe(ActorCode.ACT_11);

    const meRes = await studentMeGet(
      new NextRequest('http://localhost:3000/api/v1/students/me', {
        headers: { cookie: 'smis_sid=amanuel-session' },
      }),
    );
    const meJson = await meRes.json();
    expect(meJson.profile.studentIdNumber).toBe('MAFED-2026-0007');
    expect(meJson.profile.fullName).toBe('Amanuel Kebede Tadesse');
    expect(fetchMock).toHaveBeenCalledTimes(9);
  });
});
