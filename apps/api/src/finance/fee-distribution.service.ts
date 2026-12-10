import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { MonthlyObligationService } from './monthly-obligation.service.js';
import { BILLABLE_ENROLLMENT_STATUSES } from './monthly-obligation.service.js';
import { loadEffectiveFeeVersion } from './invoice-builder.js';
import { retireApplicantFeeInvoicesOfStudents } from './enrollment-billing.js';
import { AuditLogService } from '../audit/audit-log.service.js';

const DEFAULT_SWEEP_MS = 5 * 60_000;
/** Even when nothing seems to have changed, every enrollment is re-checked this often. */
const FULL_PASS_MS = 6 * 60 * 60_000;

export interface DistributionSummary {
  academicYearId: string;
  feeVersionId: string | null;
  enrollments: number;
  invoicesCreated: number;
  alreadyInvoiced: number;
  noApplicableFees: number;
  failed: number;
  skipped?: 'no-published-tariff' | 'unchanged';
}

/**
 * Fee distribution: a fee the School Director has approved reaches every eligible student without Finance
 * billing anyone by hand.
 *
 * - On approval the year's enrollments are billed at once (FinanceController.approveFeeVersion).
 * - Every enrollment path bills the new enrollment when it is created.
 * - This sweep is the safety net: every few minutes it bills, for each open academic year, the enrollments
 *   still missing a fee of the tariff in force (approval billing interrupted by a restart, a tariff whose
 *   effective date has just arrived, an enrollment whose own billing failed). It is idempotent and skips a
 *   year when neither its tariff nor its enrollments changed since the last pass. A fee Finance cancelled
 *   on an invoice is never re-billed automatically.
 */
@Injectable()
export class FeeDistributionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FeeDistributionService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly lastPass = new Map<string, { signature: string; at: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly obligations: MonthlyObligationService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly audit?: AuditLogService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.FEE_DISTRIBUTION_SWEEP === 'false') return;
    const every = Number(process.env.FEE_DISTRIBUTION_SWEEP_MS) || DEFAULT_SWEEP_MS;
    const first = setTimeout(() => void this.sweep(), 15_000);
    first.unref?.();
    this.timer = setInterval(() => void this.sweep(), Math.max(60_000, every));
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Academic years whose students can be billed: the current year and any year not ended yet. */
  private async openYears() {
    const today = new Date();
    return this.prisma.academicYear.findMany({
      where: { OR: [{ isCurrent: true }, { endDate: { gte: today } }] },
      select: { id: true },
      take: 10,
    });
  }

  /** One pass over the open academic years. Never throws. */
  async sweep(): Promise<DistributionSummary[]> {
    if (this.running) return [];
    this.running = true;
    const out: DistributionSummary[] = [];
    try {
      // Registration is a new-applicant fee: retire unpaid registration-only invoices of enrolled students.
      const retired = await retireApplicantFeeInvoicesOfStudents(this.prisma as any, this.audit).catch((err) => {
        this.logger.warn(`Registration invoice clean-up failed: ${err?.message ?? err}`);
        return [] as string[];
      });
      if (retired.length) this.logger.log(`Cancelled ${retired.length} registration-fee invoice(s) of enrolled students: ${retired.join(', ')}`);
      for (const year of await this.openYears()) {
        out.push(await this.distributeYear(year.id, null, { force: false }));
      }
    } catch (err: any) {
      this.logger.warn(`Fee distribution sweep failed: ${err?.message ?? err}`);
    } finally {
      this.running = false;
    }
    return out;
  }

  /**
   * Bills the year's enrollments for the fees of the tariff in force that they do not have yet.
   * userId: the person who triggered it (approval, billing desk); null for the sweep.
   */
  async distributeYear(academicYearId: string, userId: string | null, opts: { force?: boolean } = {}): Promise<DistributionSummary> {
    const base = { academicYearId, enrollments: 0, invoicesCreated: 0, alreadyInvoiced: 0, noApplicableFees: 0, failed: 0 };
    const version = await loadEffectiveFeeVersion(this.prisma, academicYearId);
    if (!version) return { ...base, feeVersionId: null, skipped: 'no-published-tariff' };

    const stats = await this.prisma.studentEnrollment.aggregate({
      where: { academicYearId, status: { in: BILLABLE_ENROLLMENT_STATUSES } },
      _count: { _all: true },
      _max: { enrolledAt: true },
    });
    const signature = `${version.id}|${stats._count._all}|${stats._max.enrolledAt?.toISOString() ?? ''}`;
    const last = this.lastPass.get(academicYearId);
    if (!opts.force && last && last.signature === signature && Date.now() - last.at < FULL_PASS_MS) {
      return { ...base, feeVersionId: version.id, enrollments: stats._count._all, skipped: 'unchanged' };
    }

    const summary = await this.obligations.billAcademicYear({ academicYearId }, userId, {
      respectCancelled: userId === null,
      auditWhenIdle: userId !== null,
    });
    if (summary.failed.length === 0) this.lastPass.set(academicYearId, { signature, at: Date.now() });
    if (summary.invoicesCreated > 0) {
      this.logger.log(`Fee distribution: ${summary.invoicesCreated} invoice(s) issued for academic year ${academicYearId}`);
      this.realtime?.publish({ domain: 'finance', action: 'TARIFF_APPLIED', invoicesCreated: summary.invoicesCreated } as any);
    }
    for (const f of summary.failed) {
      this.logger.warn(`Fee distribution: enrollment ${f.studentEnrollmentId} not billed: ${f.reason}`);
    }
    return {
      academicYearId,
      feeVersionId: summary.feeVersionId,
      enrollments: summary.enrollments,
      invoicesCreated: summary.invoicesCreated,
      alreadyInvoiced: summary.alreadyInvoiced,
      noApplicableFees: summary.noApplicableFees,
      failed: summary.failed.length,
    };
  }
}
