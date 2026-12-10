import { Prisma } from '@prisma/client';
import {
  ADMISSION_REGISTRATION_CATEGORIES,
  isApplicantFeeCategory,
  loadEffectiveFeeVersion,
  round2,
} from './invoice-builder.js';

type Tx = Prisma.TransactionClient;
type Db = Pick<Tx, 'feeVersion' | 'academicYear' | 'admissionCampaign' | 'grade'>;

/** When an applicant pays a fee line of the published tariff. */
export type AdmissionFeeStage = 'Application' | 'Registration' | 'AfterEnrollment';

export interface AdmissionFeeLine {
  feeItemId: string;
  category: string;
  /** Display name: the tariff's description, otherwise the category's name ("Registration fee"). */
  name: string;
  description: string | null;
  amountEtb: number;
  stage: AdmissionFeeStage;
  /** Billed per period (e.g. monthly tuition) rather than once. */
  recurring: boolean;
  periodCount: number;
  /** Grade the line is limited to, or null when it applies to every grade. */
  gradeId: string | null;
  appliesTo: string;
  dueDate: string | null;
}

export interface AdmissionFeeSchedule {
  academicYear: { id: string; code: string; name: string } | null;
  grade: { id: string; name: string; gradeNumber: number } | null;
  tariff: { id: string; name: string; versionNo: number; effectiveFrom: string } | null;
  fees: AdmissionFeeLine[];
  totals: { application: number; registration: number; afterEnrollmentPerPeriod: number };
}

const CATEGORY_NAMES: Record<string, string> = {
  application: 'Application fee',
  registration: 'Registration fee',
  enrollment: 'Enrollment fee',
  tuition: 'Tuition fee',
  educational: 'Educational fee',
  reinforcement: 'Reinforcement (tutorial) fee',
  transport: 'Transport fee',
  meal: 'Meal fee',
  lab: 'Laboratory fee',
  exam: 'Examination fee',
  other: 'Other fee',
};

export function admissionFeeStageOf(category: string): AdmissionFeeStage {
  const c = category.toLowerCase();
  if (isApplicantFeeCategory(c)) return 'Application';
  if (ADMISSION_REGISTRATION_CATEGORIES.has(c)) return 'Registration';
  return 'AfterEnrollment';
}

const STAGE_ORDER: Record<AdmissionFeeStage, number> = { Application: 0, Registration: 1, AfterEnrollment: 2 };

/**
 * The admission year: the one given, else the year of the admission campaign open now, else the current year.
 */
async function admissionYearId(db: Db, academicYearId?: string | null, now: Date = new Date()): Promise<string | null> {
  if (academicYearId) return academicYearId;
  const campaign = await db.admissionCampaign.findFirst({
    where: { status: 'Active', opensAt: { lte: now }, closesAt: { gte: now } },
    orderBy: { opensAt: 'desc' },
    select: { academicYearId: true },
  });
  if (campaign) return campaign.academicYearId;
  return (await db.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id ?? null;
}

/**
 * Every fee of the published tariff that applies to an applicant for one grade: the Registration fee (paid before
 * submitting, non-refundable), the Enrollment fee (paid once Admissions approves, before registration) and the
 * fees billed after enrollment (tuition and other school fees). Grade-specific lines replace the school-wide line
 * of the same category, exactly as the invoices are built. Empty when no tariff is published: nothing is invented.
 */
export async function admissionFeeScheduleFor(
  db: Db,
  input: { academicYearId?: string | null; gradeId?: string | null; gradeNumber?: number | null; asOf?: Date },
): Promise<AdmissionFeeSchedule> {
  const asOf = input.asOf ?? new Date();
  const yearId = await admissionYearId(db, input.academicYearId, asOf);
  const year = yearId
    ? await db.academicYear.findUnique({ where: { id: yearId }, select: { id: true, code: true, name: true } })
    : null;
  const grade = input.gradeId
    ? await db.grade.findUnique({ where: { id: input.gradeId }, select: { id: true, name: true, gradeNumber: true } })
    : input.gradeNumber
      ? await db.grade.findFirst({
          where: { gradeNumber: input.gradeNumber, isActive: true },
          select: { id: true, name: true, gradeNumber: true },
        })
      : null;
  const empty: AdmissionFeeSchedule = {
    academicYear: year,
    grade,
    tariff: null,
    fees: [],
    totals: { application: 0, registration: 0, afterEnrollmentPerPeriod: 0 },
  };
  if (!year) return empty;
  const version = await loadEffectiveFeeVersion(db, year.id, asOf);
  if (!version) return empty;

  const gradeNames = new Map<string, string>();
  const gradeIds = [...new Set(version.feeItems.map((fi) => fi.gradeId).filter((g): g is string => !!g))];
  if (gradeIds.length) {
    const rows = await db.grade.findMany({ where: { id: { in: gradeIds } }, select: { id: true, name: true }, take: 50 });
    rows.forEach((g) => gradeNames.set(g.id, g.name));
  }

  // Lines for this grade, combined as the invoices combine them: the Application fee is the grade's own line when
  // it has one, else the school-wide line (resolveApplicationFee); every other fee bills the school-wide lines plus
  // the grade's lines (registration and enrollment billing). Without a grade only school-wide lines are certain.
  const applicable = version.feeItems.filter((fi) => Number(fi.amountEtb) > 0 && (!fi.gradeId || (grade && fi.gradeId === grade.id)));
  // The Application fee is the grade's own line when it has one, else the school-wide line (resolveApplicationFee);
  // every other fee, the Registration fee included, bills the school-wide lines plus the grade's lines.
  const isApplication = (fi: { category: string }) => fi.category.toLowerCase() === 'application';
  const gradeHasOwnApplicationFee = applicable.some((fi) => fi.gradeId && isApplication(fi));
  const lines = applicable
    .filter((fi) => !(isApplication(fi) && !fi.gradeId && gradeHasOwnApplicationFee))
    .map<AdmissionFeeLine>((fi) => {
      const stage = admissionFeeStageOf(fi.category);
      const description = fi.description?.trim() || null;
      return {
        feeItemId: fi.id,
        category: fi.category,
        name: description ?? CATEGORY_NAMES[fi.category.toLowerCase()] ?? `${fi.category} fee`,
        description,
        amountEtb: round2(Number(fi.amountEtb)),
        stage,
        // Application and registration-stage fees are billed once, whatever the flag says.
        recurring: stage === 'AfterEnrollment' && fi.isRecurringPeriodized,
        periodCount: version.periodCount,
        gradeId: fi.gradeId,
        appliesTo: fi.gradeId ? (gradeNames.get(fi.gradeId) ?? 'One grade') : 'All grades',
        dueDate: fi.dueDate ? fi.dueDate.toISOString().slice(0, 10) : null,
      };
    })
    .sort((a, b) => STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || a.name.localeCompare(b.name));

  const sum = (xs: AdmissionFeeLine[]) => round2(xs.reduce((s, l) => s + l.amountEtb, 0));
  return {
    academicYear: year,
    grade,
    tariff: {
      id: version.id,
      name: version.name,
      versionNo: version.versionNo,
      effectiveFrom: version.effectiveFrom.toISOString().slice(0, 10),
    },
    fees: lines,
    totals: {
      application: sum(lines.filter((l) => l.stage === 'Application')),
      registration: sum(lines.filter((l) => l.stage === 'Registration')),
      afterEnrollmentPerPeriod: sum(lines.filter((l) => l.stage === 'AfterEnrollment' && l.recurring)),
    },
  };
}
