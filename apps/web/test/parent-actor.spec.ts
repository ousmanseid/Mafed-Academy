import { describe, it, expect } from 'vitest';
import {
  INITIAL_PARENT_PROFILE,
  INITIAL_LINKED_WARDS,
  INITIAL_WARD_ATTENDANCE,
  INITIAL_WARD_RESULTS,
  INITIAL_WARD_FEE_OBLIGATIONS,
  INITIAL_WARD_PAYMENTS,
  INITIAL_PARENT_REQUESTS,
  INITIAL_PARENT_ANNOUNCEMENTS,
  INITIAL_PARENT_NOTIFICATIONS,
} from '../src/lib/parent-data';
import { PARENT_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getChildrenRoute } from '../src/app/api/v1/parents/children/route';
import { POST as postLinkRequestRoute } from '../src/app/api/v1/parents/link-request/route';

describe('ACT-12: Parent / Guardian Actor Specification & Data Integrity', () => {
  it('defines the official 10 dedicated parent navigation items', () => {
    expect(PARENT_NAV_ITEMS).toHaveLength(10);

    const labels = PARENT_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Family Dashboard');
    expect(labels).toContain('My Wards & Linking');
    expect(labels).toContain('Ward Attendance');
    expect(labels).toContain('Academic Reports');
    expect(labels).toContain('Tuition & Fees');
    expect(labels).toContain('School Circulars');
    expect(labels).toContain('Alerts & Messages');
    expect(labels).toContain('Requests & Inquiries');
    expect(labels).toContain('Keleme Family Help');
    expect(labels).toContain('Parent Profile');

    // All routes must point under /parent
    PARENT_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/parent(\/|$)/);
    });
  });

  it('verifies parent Ato Fikru Alemu Haile profile metadata', () => {
    expect(INITIAL_PARENT_PROFILE.fullName).toBe('Ato Fikru Alemu Haile');
    expect(INITIAL_PARENT_PROFILE.relationshipType).toBe('Father');
    expect(INITIAL_PARENT_PROFILE.email).toBe('parent.fikru@parent.mafed.edu.et');
    expect(INITIAL_PARENT_PROFILE.phone).toBe('+251911998877');
    expect(INITIAL_PARENT_PROFILE.nationalIdNumber).toBe('ET-AA-BOL-2019-94812');
    expect(INITIAL_PARENT_PROFILE.addressSubcity).toBe('Bole Sub-City');
    expect(INITIAL_PARENT_PROFILE.occupation).toBe('Senior Infrastructure & Civil Engineer');
    expect(INITIAL_PARENT_PROFILE.preferredChannel).toBe('BOTH');
  });

  it('verifies multi-child linked wards registry and status segregation', () => {
    expect(INITIAL_LINKED_WARDS).toHaveLength(3);

    const kaleb = INITIAL_LINKED_WARDS.find((w) => w.studentCode === 'STD-2026-0042');
    expect(kaleb).toBeDefined();
    expect(kaleb?.fullName).toBe('Kaleb Fikru Alemu');
    expect(kaleb?.grade).toBe('Grade 11');
    expect(kaleb?.section).toBe('Section 11-A');
    expect(kaleb?.verificationStatus).toBe('Verified');
    expect(kaleb?.academicAccess).toBe(true);
    expect(kaleb?.financialAccess).toBe(true);

    const bethlehem = INITIAL_LINKED_WARDS.find((w) => w.studentCode === 'STD-2026-0104');
    expect(bethlehem).toBeDefined();
    expect(bethlehem?.fullName).toBe('Bethlehem Fikru Alemu');
    expect(bethlehem?.grade).toBe('Grade 8');
    expect(bethlehem?.section).toBe('Section 8-B');
    expect(bethlehem?.verificationStatus).toBe('Verified');
    expect(bethlehem?.academicAccess).toBe(true);
    expect(bethlehem?.financialAccess).toBe(true);

    const yonatan = INITIAL_LINKED_WARDS.find((w) => w.studentCode === 'STD-2026-0319');
    expect(yonatan).toBeDefined();
    expect(yonatan?.fullName).toBe('Yonatan Fikru Alemu');
    expect(yonatan?.verificationStatus).toBe('Pending');
    // Security check: pending ward MUST NOT have access granted
    expect(yonatan?.academicAccess).toBe(false);
    expect(yonatan?.financialAccess).toBe(false);
  });

  it('enforces multi-child data isolation across attendance, academic results, and fees', () => {
    // Attendance isolation
    const kalebAttendance = INITIAL_WARD_ATTENDANCE['STD-2026-0042'] || [];
    const bethlehemAttendance = INITIAL_WARD_ATTENDANCE['STD-2026-0104'] || [];
    expect(kalebAttendance.length).toBeGreaterThan(0);
    expect(bethlehemAttendance.length).toBeGreaterThan(0);
    expect(kalebAttendance.every((s) => s.studentCode === 'STD-2026-0042')).toBe(true);
    expect(bethlehemAttendance.every((s) => s.studentCode === 'STD-2026-0104')).toBe(true);

    // Results isolation
    const kalebResults = INITIAL_WARD_RESULTS['STD-2026-0042'] || [];
    const bethlehemResults = INITIAL_WARD_RESULTS['STD-2026-0104'] || [];
    expect(kalebResults.length).toBe(7); // Grade 11 STEM subjects
    expect(bethlehemResults.length).toBe(4); // Grade 8 subjects
    expect(kalebResults.every((r) => r.studentCode === 'STD-2026-0042')).toBe(true);
    expect(bethlehemResults.every((r) => r.studentCode === 'STD-2026-0104')).toBe(true);

    // Fees isolation
    const kalebFees = INITIAL_WARD_FEE_OBLIGATIONS['STD-2026-0042'] || [];
    const bethlehemFees = INITIAL_WARD_FEE_OBLIGATIONS['STD-2026-0104'] || [];
    expect(kalebFees.length).toBe(10); // 10 monthly installments
    expect(bethlehemFees.length).toBe(1); // Annual lump sum installment
    expect(kalebFees.every((f) => f.studentCode === 'STD-2026-0042')).toBe(true);
    expect(bethlehemFees.every((f) => f.studentCode === 'STD-2026-0104')).toBe(true);
  });

  it('validates MoE 85% attendance compliance for verified wards', () => {
    INITIAL_LINKED_WARDS.filter((w) => w.verificationStatus === 'Verified').forEach((ward) => {
      const records = INITIAL_WARD_ATTENDANCE[ward.studentCode] || [];
      expect(records.length).toBeGreaterThan(0);
      const presentCount = records.filter(
        (r) => r.status === 'Present' || r.status === 'AbsentExcused'
      ).length;
      const rate = (presentCount / records.length) * 100;
      expect(rate).toBeGreaterThanOrEqual(85);
    });
  });

  it('validates financial records structure and receipt verification codes', () => {
    const kalebPayments = INITIAL_WARD_PAYMENTS['STD-2026-0042'] || [];
    expect(kalebPayments.length).toBeGreaterThan(0);

    const verifiedPayments = kalebPayments.filter((p) => p.status === 'Verified');
    expect(verifiedPayments.length).toBeGreaterThan(0);

    verifiedPayments.forEach((p) => {
      expect(p.receiptNumber).toMatch(/^RCT-2026-/);
      expect(p.verifiedAt).toBeDefined();
    });
  });

  it('verifies parent request tickets and discussion audit threads', () => {
    expect(INITIAL_PARENT_REQUESTS.length).toBeGreaterThan(0);

    INITIAL_PARENT_REQUESTS.forEach((ticket) => {
      expect(ticket.id).toMatch(/^pr-/);
      expect(ticket.ticketNumber).toMatch(/^PR-2026-/);
      expect(ticket.comments.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('verifies GET /api/v1/parents/children route returns authorized ward data with IC-04 gate', async () => {
    const req = new Request('http://localhost:3000/api/v1/parents/children');
    const res = await getChildrenRoute(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.wards).toHaveLength(3);

    const verifiedWard = body.data.wards.find((w: any) => w.studentCode === 'STD-2026-0042');
    expect(verifiedWard.academicSummary).not.toBeNull();
    expect(verifiedWard.academicSummary.termGpa).toBe(3.82);

    const pendingWard = body.data.wards.find((w: any) => w.studentCode === 'STD-2026-0319');
    expect(pendingWard.verificationStatus).toBe('Pending');
    // IC-04 Gate check: academic and financial summaries must be null for pending wards
    expect(pendingWard.academicSummary).toBeNull();
    expect(pendingWard.financialSummary).toBeNull();
  });

  it('verifies POST /api/v1/parents/link-request route queues request with 48h SLA', async () => {
    const validReq = new Request('http://localhost:3000/api/v1/parents/link-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: 'STD-2026-0500',
        birthDate: '2010-04-12',
        relationshipType: 'LegalGuardian',
        documentName: 'kebele_guardianship_affidavit.pdf',
      }),
    });

    const res = await postLinkRequestRoute(validReq);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.studentCode).toBe('STD-2026-0500');
    expect(body.data.status).toBe('Pending');
    expect(body.data.slaHours).toBe(48);

    // Missing required field returns 400
    const badReq = new Request('http://localhost:3000/api/v1/parents/link-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentCode: 'STD-2026-0500' }),
    });

    const badRes = await postLinkRequestRoute(badReq);
    expect(badRes.status).toBe(400);
  });
});
