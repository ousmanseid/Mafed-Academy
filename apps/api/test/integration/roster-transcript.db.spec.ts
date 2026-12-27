/** Real-PostgreSQL test of the paged roster and the transcript. Opt-in like payment-allocation.db.spec.ts. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('roster and transcript (isolated test DB)', () => {
  let prisma: PrismaService;
  let workflow: EnrollmentWorkflowService;
  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    workflow = Object.assign(Object.create(EnrollmentWorkflowService.prototype), { prisma });
  });
  afterAll(() => prisma?.$disconnect());

  it('pages the roster, keeps the total and filters by result', async () => {
    const enr = await prisma.studentEnrollment.findFirstOrThrow({ where: { publishedResults: { some: {} } } });
    const read = (extra: object) => workflow.listRegistrarQueue({ view: 'roster', academicYearId: enr.academicYearId, gradeId: enr.gradeId, pageSize: 10, ...extra }) as Promise<any>;
    const [one, two, pending, pass] = await Promise.all([read({ page: 1 }), read({ page: 2 }), read({ outcome: 'Pending' }), read({ outcome: 'Pass' })]);
    expect(one.students).toHaveLength(10);
    expect(new Set([...one.students, ...two.students].map((s: any) => s.id)).size).toBe(20);
    expect(one.total).toBe(await prisma.studentEnrollment.count({ where: { academicYearId: enr.academicYearId, gradeId: enr.gradeId } }));
    expect(pending.total + pass.total).toBeLessThanOrEqual(one.total);
    expect(one.students.every((s: any) => s.rosterEnrollment.gradeId === enr.gradeId)).toBe(true);
    expect(JSON.stringify(one).length).toBeLessThan(120_000);
  });

  it('prints published marks only', async () => {
    const enr = await prisma.studentEnrollment.findFirstOrThrow({ where: { publishedResults: { some: {} } }, include: { publishedResults: true } });
    const t = await new StudentAcademicResultsService(prisma).getTranscript(enr.studentId);
    const year = t.years.find((y) => y.enrollmentId === enr.id)!;
    const printed = year.subjects.filter((s) => s.semester1 !== null).length + year.subjects.filter((s) => s.semester2 !== null).length;
    expect(printed).toBe(enr.publishedResults.length);
    const none = await prisma.studentEnrollment.findFirstOrThrow({ where: { publishedResults: { none: {} }, studentMarks: { some: {} } } }).catch(() => null);
    if (none) expect((await new StudentAcademicResultsService(prisma).getTranscript(none.studentId)).years).toHaveLength(0);
  });
});
