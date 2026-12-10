import { describe, it, expect } from 'vitest';
import { Prisma } from '@prisma/client';
import { admissionFeeScheduleFor, admissionFeeStageOf } from '../../src/finance/admission-fee-schedule.js';

const YEAR = { id: 'year-1', code: '2026-2027', name: '2026/2027' };
const G9 = { id: 'g9', name: 'Grade 9', gradeNumber: 9 };
const G10 = { id: 'g10', name: 'Grade 10', gradeNumber: 10 };

const item = (id: string, category: string, amount: number, over: Record<string, unknown> = {}) => ({
  id,
  feeVersionId: 'v-pub',
  gradeId: null as string | null,
  category,
  description: null as string | null,
  amountEtb: new Prisma.Decimal(amount),
  isRecurringPeriodized: false,
  dueDate: null as Date | null,
  createdAt: new Date(),
  ...over,
});

function fakeDb(opts: { versions: any[]; campaignYearId?: string | null }) {
  return {
    admissionCampaign: { findFirst: async () => (opts.campaignYearId ? { academicYearId: opts.campaignYearId } : null) },
    academicYear: {
      findFirst: async () => ({ id: YEAR.id }),
      findUnique: async ({ where }: any) => (where.id === YEAR.id ? YEAR : null),
    },
    grade: {
      findUnique: async ({ where }: any) => [G9, G10].find((g) => g.id === where.id) ?? null,
      findFirst: async ({ where }: any) => [G9, G10].find((g) => g.gradeNumber === where.gradeNumber) ?? null,
      findMany: async ({ where }: any) => [G9, G10].filter((g) => where.id.in.includes(g.id)),
    },
    feeVersion: {
      findMany: async ({ where }: any) =>
        opts.versions.filter((v) => v.academicYearId === where.academicYearId && where.status.in.includes(v.status)),
    },
  } as any;
}

const published = (feeItems: any[], over: Record<string, unknown> = {}) => ({
  id: 'v-pub',
  academicYearId: YEAR.id,
  versionNo: 3,
  name: 'School Fee',
  status: 'Active',
  periodCount: 10,
  effectiveFrom: new Date('2026-09-01T00:00:00Z'),
  effectiveTo: null,
  feeItems,
  ...over,
});

describe('admission fee schedule shown to applicants (published tariff only)', () => {
  it('lists the registration fee (paid before submitting) and after-enrollment fees for the grade, with year, tariff and grade', async () => {
    const db = fakeDb({
      campaignYearId: YEAR.id,
      versions: [
        published([
          item('app', 'Application', 400),
          item('reg9', 'Registration', 1500, { gradeId: 'g9', dueDate: new Date('2027-01-15T00:00:00Z') }),
          item('reg10', 'Registration', 1800, { gradeId: 'g10' }),
          item('tui', 'Tuition', 5000, { isRecurringPeriodized: true }),
          item('lab', 'Lab', 300, { description: 'Science lab' }),
        ]),
      ],
    });
    const s = await admissionFeeScheduleFor(db, { gradeNumber: 9 });
    expect(s.academicYear?.code).toBe('2026-2027');
    expect(s.grade?.name).toBe('Grade 9');
    expect(s.tariff).toMatchObject({ name: 'School Fee', versionNo: 3 });
    expect(s.fees.map((f) => [f.feeItemId, f.stage, f.amountEtb])).toEqual([
      ['app', 'Application', 400],
      ['reg9', 'Application', 1500],
      ['lab', 'AfterEnrollment', 300],
      ['tui', 'AfterEnrollment', 5000],
    ]);
    const reg = s.fees.find((f) => f.feeItemId === 'reg9')!;
    expect(reg).toMatchObject({ name: 'Registration fee', appliesTo: 'Grade 9', dueDate: '2027-01-15', recurring: false });
    expect(s.fees.find((f) => f.feeItemId === 'lab')!.name).toBe('Science lab');
    expect(s.fees.find((f) => f.feeItemId === 'tui')!.recurring).toBe(true);
    // Registration is paid with the application fee before submission; nothing is left for the post-approval stage.
    expect(s.totals).toEqual({ application: 1900, registration: 0, afterEnrollmentPerPeriod: 5000 });
  });

  it("uses the grade's own Application fee instead of the school-wide one, as the invoice does", async () => {
    const db = fakeDb({
      versions: [published([item('app-all', 'Application', 400), item('app-9', 'Application', 450, { gradeId: 'g9' })])],
    });
    const nine = await admissionFeeScheduleFor(db, { gradeId: 'g9' });
    expect(nine.fees.map((f) => f.feeItemId)).toEqual(['app-9']);
    const ten = await admissionFeeScheduleFor(db, { gradeId: 'g10' });
    expect(ten.fees.map((f) => f.feeItemId)).toEqual(['app-all']);
  });

  it('shows nothing payable when no tariff is published (drafts, submitted or deactivated tariffs are ignored)', async () => {
    const db = fakeDb({
      versions: [
        published([item('a', 'Application', 400)], { id: 'draft', status: 'Draft' }),
        published([item('b', 'Registration', 900)], { id: 'proposed', status: 'Proposed' }),
        published([item('c', 'Tuition', 5000)], { id: 'off', status: 'Deactivated' }),
      ],
    });
    const s = await admissionFeeScheduleFor(db, { gradeNumber: 9 });
    expect(s.tariff).toBeNull();
    expect(s.fees).toEqual([]);
    expect(s.academicYear?.id).toBe(YEAR.id);
  });

  it('a revised and published tariff changes the amounts shown', async () => {
    const versions = [published([item('reg', 'Registration', 1500)])];
    const db = fakeDb({ versions });
    expect((await admissionFeeScheduleFor(db, { gradeNumber: 9 })).fees[0].amountEtb).toBe(1500);
    versions[0].status = 'Superseded';
    versions.push(published([item('reg2', 'Registration', 1750)], { id: 'v-new', versionNo: 4 }));
    const after = await admissionFeeScheduleFor(db, { gradeNumber: 9 });
    expect(after.tariff?.versionNo).toBe(4);
    expect(after.fees.map((f) => [f.feeItemId, f.amountEtb])).toEqual([['reg2', 1750]]);
  });

  it('maps categories to the stage the applicant pays them', () => {
    expect(admissionFeeStageOf('Application')).toBe('Application');
    expect(admissionFeeStageOf('registration')).toBe('Application');
    expect(admissionFeeStageOf('Enrollment')).toBe('Registration');
    expect(admissionFeeStageOf('Tuition')).toBe('AfterEnrollment');
  });
});
