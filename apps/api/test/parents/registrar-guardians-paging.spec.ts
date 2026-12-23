import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { GuardianManagementService } from '../../src/parents/guardian-management.service.js';

// Regression: the registrar guardians endpoint loaded every guardian and link and filtered them in
// Node (9.3 MB, ~1.7 s at 3,600 students). Search, totals and paging now run in SQL; only the rows on
// the page are loaded in full, and the response shape stays the same.

// Flattens a tagged-template call (including nested Prisma.sql fragments) into text and values.
const flat = (call: any[]) => Prisma.sql(call[0], ...call.slice(1));
const sqlText = (call: any[]) => flat(call).sql.replace(/\s+/g, ' ');
const sqlValues = (call: any[]) => flat(call).values as unknown[];

function buildPrisma() {
  const link = (id: string, guardianId: string, status: string, isActive = true) => ({
    id,
    guardianId,
    studentId: `stu-${id}`,
    relationshipType: 'Mother',
    verificationStatus: status,
    isPrimary: true,
    isActive,
    academicAccess: true,
    financialAccess: true,
    notificationAccess: true,
    effectiveDate: null,
    remarks: null,
    rejectionReason: null,
    legalDocumentFileId: id === 'l1' ? 'file-1' : null,
    verifiedByUserId: null,
    verifiedAt: null,
    deactivatedAt: null,
    deactivationReason: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    student: {
      studentCode: `MA-${id}`,
      person: { firstName: 'Abel', middleName: '', lastName: id },
      enrollments: [{ gradeId: 'g9', sectionId: 'sA', academicYearId: 'y1' }],
    },
  });
  const guardian = (id: string) => ({
    id,
    personId: `p-${id}`,
    nationalId: null,
    address: null,
    occupation: null,
    preferredChannel: 'Email',
    defaultRelationship: 'Mother',
    notes: null,
    person: {
      firstName: 'Hana',
      middleName: '',
      lastName: id,
      primaryEmail: `${id}@example.test`,
      primaryPhone: '0911',
      userAccount: { id: `u-${id}`, username: `hana.${id}`, email: null, status: 'Active', activatedAt: null, lastLoginAt: null },
    },
  });

  const $queryRaw = vi.fn(async (...call: any[]) => {
    const text = sqlText(call);
    if (text.includes('"totalGuardians"')) {
      return [{ totalGuardians: 3604, pendingCount: 7, verifiedCount: 3000, rejectedCount: 2, revokedCount: 1 }];
    }
    if (text.includes('JOIN document_file f')) return [{ id: 'file-1', originalFilename: 'custody.pdf', mimeType: 'application/pdf' }];
    if (text.includes('FROM guardian g') && text.includes('COUNT(*) OVER()')) return [{ id: 'gB', total: 41 }, { id: 'gA', total: 41 }];
    if (text.includes("NOT IN ('Pending', 'MoreDocumentsRequested')")) return [{ id: 'l1', total: 3010 }];
    if (text.includes("IN ('Pending', 'MoreDocumentsRequested')")) return [{ id: 'l2', total: 7 }];
    return [{ id: 'l2', total: 3017 }, { id: 'l1', total: 3017 }];
  });
  const links = [link('l1', 'gA', 'Verified'), link('l2', 'gB', 'Pending'), link('l3', 'gA', 'Revoked', false)];
  return {
    $queryRaw,
    parentStudentLink: { findMany: vi.fn(async () => links) },
    guardian: { findMany: vi.fn(async () => [guardian('gA'), guardian('gB')]) },

    auditLog: {
      findMany: vi.fn(async () => [{ targetId: 'gA', afterRedacted: { emailSent: true }, createdAt: new Date('2026-12-02T00:00:00Z') }]),
    },
    grade: { findMany: vi.fn(async () => [{ id: 'g9', name: 'Grade 9' }]) },
    section: { findMany: vi.fn(async () => [{ id: 'sA', name: 'A' }]) },
    academicYear: { findMany: vi.fn(async () => [{ id: 'y1', name: '2026/27' }]) },
    userAccount: { findMany: vi.fn(async () => []) },
  };
}

const build = (prisma: any) =>
  new GuardianManagementService(prisma, { log: vi.fn() } as any, {} as any, {} as any, {} as any);

describe('registrar guardians list: SQL search, totals and paging', () => {
  it('returns database totals and only the page rows, in page order, with the unchanged shape', async () => {
    const prisma = buildPrisma();
    const res = await build(prisma).listRegistrarGuardiansAndLinks({ limit: '50' });

    expect(res.limit).toBe(50);
    expect(res.totals).toEqual({ pendingLinks: 7, historyLinks: 3010, allLinks: 3017, guardians: 41 });
    expect(res.stats).toEqual({ totalGuardians: 3604, pendingCount: 7, verifiedCount: 3000, rejectedCount: 2, revokedCount: 1 });
    expect(res.allLinks.map((l) => l.id)).toEqual(['l2', 'l1']);
    expect(res.pendingLinks.map((l) => l.id)).toEqual(['l2']);
    expect(res.guardians.map((g) => g.id)).toEqual(['gB', 'gA']);

    const l1 = res.allLinks.find((l) => l.id === 'l1')!;
    expect(l1).toMatchObject({
      guardianName: 'Hana gA',
      guardianEmail: 'gA@example.test',
      studentName: 'Abel l1',
      grade: 'Grade 9',
      section: 'A',
      legalDocument: { fileName: 'custody.pdf', viewUrl: '/api/v1/files/file-1/view' },
    });
    const gA = res.guardians.find((g) => g.id === 'gA')!;
    expect(gA.links.map((l) => l.linkId)).toEqual(['l1', 'l3']);
    expect(gA.linkedStudentsCount).toBe(1); // the revoked link is inactive
    expect(gA.lastEmailDispatch).toMatchObject({ emailSent: true });
    // No password hashes or other account secrets in the list.
    expect(JSON.stringify(res)).not.toMatch(/passwordHash|password_hash/);
  });

  it('passes the limit to SQL and loads full rows only for the page', async () => {
    const prisma = buildPrisma();
    await build(prisma).listRegistrarGuardiansAndLinks({ limit: 5000 });
    for (const call of prisma.$queryRaw.mock.calls.filter((c) => sqlText(c).includes('LIMIT'))) {
      expect(sqlValues(call)).toContain(1000); // capped
    }
    const where = (prisma.parentStudentLink.findMany.mock.calls[0] as any[])[0].where;
    expect(where.OR[0].id.in.sort()).toEqual(['l1', 'l2']);
    expect(where.OR[1].guardianId.in).toEqual(['gB', 'gA']);
  });

  it('escapes LIKE wildcards so a search for "%" or "_" does not match everything', async () => {
    const prisma = buildPrisma();
    await build(prisma).listRegistrarGuardiansAndLinks({ q: ' 50%_off\\ ', status: 'Verified' });
    const values = prisma.$queryRaw.mock.calls.flatMap((c) => sqlValues(c));
    expect(values).toContain('%50\\%\\_off\\\\%');
    expect(values).toContain('Verified');
    expect(values).not.toContain('%%');
  });

  it('applies no search or status filter when they are empty or ALL', async () => {
    const prisma = buildPrisma();
    await build(prisma).listRegistrarGuardiansAndLinks({ q: '   ', status: 'ALL' });
    const values = prisma.$queryRaw.mock.calls.flatMap((c) => sqlValues(c));
    expect(values.filter((v) => typeof v === 'string')).toEqual([]);
    expect(values).toContain(100); // default limit
  });
});
