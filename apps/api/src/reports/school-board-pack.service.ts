import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { InstitutionalMetricsService } from './institutional-metrics.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface GenerateBoardPackDto {
  academicYearId?: string;
  governanceMeetingId?: string;
  quarterLabel: string; // e.g. "Q1 2026/27", "Term 1 2026/27"
}

export interface BoardPackContent {
  institution: string;
  generatedAt: string;
  quarterLabel: string;
  meetingCode?: string;
  executiveMetrics: any;
  governanceDecisionsCount: number;
  recentGovernanceDecisions: Array<{
    decisionNumber: string;
    decisionType: string;
    summary: string;
  }>;
  disciplinarySummary: {
    totalOpenCases: number;
    severeCount: number;
    majorCount: number;
  };
  capacitySummary: {
    totalCapacitiesTracked: number;
    totalReservedSeats: number;
  };
}

/**
 * Enterprise School Board Review Pack Service (MOD-12, ACT-15, TC-059, SC-07)
 * Source Authority: ARCHITECTURE.md, TC-059, SC-07, Table 4.1 (REP-GOV-01)
 *
 * Rules:
 * - Assembles high-level institutional governance packs for the School Board (ACT-15)
 * - SC-07: Scoped aggregated view without leaking individual student/staff confidential PII
 * - TC-059: Persists immutable snapshot in report_snapshot (REP-GOV-01) with authoritative server timestamp
 */
@Injectable()
export class SchoolBoardPackService {
  private readonly logger = new Logger(SchoolBoardPackService.name);

  public static readonly REPORT_CODE = 'REP-GOV-01';

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly metricsService: InstitutionalMetricsService,
    @Optional() private readonly mailer?: IamMailerService,
  ) { }

  /**
   * Assemble and persist official School Board pack snapshot (TC-059, SC-07)
   */
  async generateBoardPack(
    dto: GenerateBoardPackDto,
    generatedByUserId: string,
  ): Promise<{ snapshotId: string; reportCode: string; generatedAt: Date; content: BoardPackContent }> {
    if (!dto.quarterLabel || dto.quarterLabel.trim().length === 0) {
      throw Errors.validation('Quarter or term label is required for Board Pack.');
    }

    // 1. Resolve meeting code if meeting ID supplied
    let meetingCode: string | undefined;
    const metrics = this.metricsService.getExecutiveOverview(dto.academicYearId);
    metrics.catch(() => undefined); // awaited below
    if (dto.governanceMeetingId) {
      const meeting = await this.prisma.governanceMeeting.findUnique({
        where: { id: dto.governanceMeetingId },
      });
      if (!meeting) {
        throw Errors.notFound(`Governance meeting ${dto.governanceMeetingId} not found.`);
      }
      meetingCode = meeting.meetingCode;
    }

    // 2. Fetch Executive KPIs first (needed only if academicYearId was omitted for disciplinary filtering)
    const executiveMetrics = await metrics;
    const targetYearId = dto.academicYearId || executiveMetrics.academicYear.id;

    // 3–5. Run remaining independent reads concurrently and count disciplinary severities in SQL.
    const [decisions, disciplinaryBySeverity, capacities, reservationsCount] = await Promise.all([
      this.prisma.governanceDecision.findMany({
        where: dto.governanceMeetingId ? { governanceMeetingId: dto.governanceMeetingId } : undefined,
        orderBy: { decidedAt: 'desc' },
        take: 20,
      }),
      typeof (this.prisma.disciplinaryCase as any).groupBy === 'function'
        ? this.prisma.disciplinaryCase.groupBy({
            by: ['severity'],
            where: {
              academicYearId: targetYearId,
              status: { in: ['Open', 'Investigating', 'HearingScheduled'] },
            },
            _count: { _all: true },
          })
        : this.prisma.disciplinaryCase
            .findMany({
              where: {
                academicYearId: targetYearId,
                status: { in: ['Open', 'Investigating', 'HearingScheduled'] },
              },
              select: { severity: true },
              take: 5000,
            })
            .then((rows) => {
              const counts = new Map<string, number>();
              for (const r of rows) counts.set(r.severity, (counts.get(r.severity) ?? 0) + 1);
              return [...counts.entries()].map(([severity, count]) => ({ severity, _count: { _all: count } }));
            }),
      this.prisma.seatCapacity.findMany({
        where: dto.academicYearId ? { campaign: { academicYearId: dto.academicYearId } } : undefined,
        select: { approvedSeats: true },
        take: 500,
      }),
      this.prisma.seatReservation.count({
        where: { status: 'Active' },
      }),
    ]);

    const totalOpenCases = disciplinaryBySeverity.reduce(
      (sum, c) => sum + (c._count?._all ?? 0),
      0,
    );
    const severeCount =
      disciplinaryBySeverity.find((c) => c.severity === 'Severe')?._count?._all ?? 0;
    const majorCount =
      disciplinaryBySeverity.find((c) => c.severity === 'Major')?._count?._all ?? 0;

    // 6. Build Content Payload
    const now = new Date();
    const content: BoardPackContent = {
      institution: 'MAFED Academy',
      generatedAt: now.toISOString(),
      quarterLabel: dto.quarterLabel,
      meetingCode,
      executiveMetrics,
      governanceDecisionsCount: decisions.length,
      recentGovernanceDecisions: decisions.map((d) => ({
        decisionNumber: d.decisionNumber,
        decisionType: d.decisionType,
        summary: d.summary,
      })),
      disciplinarySummary: {
        totalOpenCases,
        severeCount,
        majorCount,
      },
      capacitySummary: {
        totalCapacitiesTracked: capacities.length,
        totalReservedSeats: reservationsCount,
      },
    };

    // 7. Persist Immutable Report Snapshot (TC-059, TC-069)
    const snapshot = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reportSnapshot.create({
        data: {
          reportCode: SchoolBoardPackService.REPORT_CODE,
          generatedByUserId,
          scopeFilterJson: {
            academicYearId: dto.academicYearId,
            governanceMeetingId: dto.governanceMeetingId,
            quarterLabel: dto.quarterLabel,
            meetingCode,
          },
          generatedAt: now,
          rowCount: decisions.length + capacities.length + totalOpenCases,
          fileStorageKey: JSON.stringify(content), // Stored as inline snapshot or key
        },
      });

      await this.audit.log(
        {
          actorUserId: generatedByUserId,
          action: 'BOARD_PACK_GENERATED',
          entityType: 'ReportSnapshot',
          entityId: created.id,
          details: {
            reportCode: SchoolBoardPackService.REPORT_CODE,
            quarterLabel: dto.quarterLabel,
            meetingCode,
          },
        },
        tx,
      );

      return created;
    });

    this.logger.log(
      `Generated School Board review pack snapshot ${snapshot.id} (${dto.quarterLabel})`,
    );

    if (typeof (this.prisma as any).userRole?.findMany === 'function') {
      void this.notifyBoardMembers(snapshot.id, dto.quarterLabel).catch((err) =>
        this.logger.warn(`Board pack notification failed: ${(err as Error)?.message || err}`),
      );
    }

    return {
      snapshotId: snapshot.id,
      reportCode: snapshot.reportCode,
      generatedAt: snapshot.generatedAt,
      content,
    };
  }

  private async notifyBoardMembers(snapshotId: string, quarterLabel: string) {
    const members = await this.prisma.userRole.findMany({
      where: { revokedAt: null, role: { code: ActorCode.ACT_15 }, user: { status: 'Active' } },
      select: {
        userId: true,
        user: { select: { email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } } },
      },
      take: 30,
    });
    if (members.length === 0) return;
    if (typeof (this.prisma as any).notification?.createMany === 'function') {
      await this.prisma.notification.createMany({
        data: members.map((m) => ({
          recipientUserId: m.userId,
          category: 'Announcement',
          title: `School Board Review Pack Published (${quarterLabel})`.slice(0, 160),
          body: `The School Board governance review pack for ${quarterLabel} is ready for review.`,
        })),
      });
    }
    if (this.mailer && typeof this.mailer.sendBoardPackPublishedEmail === 'function') {
      await Promise.allSettled(
        members.map((m) => {
          const toEmail = (m.user?.email || m.user?.person?.primaryEmail || '').trim();
          if (!toEmail) return Promise.resolve();
          const name = `${m.user?.person?.firstName ?? ''} ${m.user?.person?.lastName ?? ''}`.trim() || m.user?.username || 'Board Member';
          return this.mailer!.sendBoardPackPublishedEmail({ toEmail, recipientName: name, quarterLabel, snapshotId });
        }),
      );
    }
  }

  /**
   * Retrieve past board pack by snapshot ID
   */
  async getBoardPackBySnapshotId(snapshotId: string) {
    const snapshot = await this.prisma.reportSnapshot.findUnique({
      where: { id: snapshotId },
    });

    if (!snapshot) {
      throw Errors.notFound(`Board pack snapshot ${snapshotId} not found.`);
    }

    let parsedContent: BoardPackContent | null = null;
    if (snapshot.fileStorageKey) {
      try {
        parsedContent = JSON.parse(snapshot.fileStorageKey);
      } catch {
        parsedContent = null;
      }
    }

    return {
      snapshotId: snapshot.id,
      reportCode: snapshot.reportCode,
      generatedAt: snapshot.generatedAt,
      generatedByUserId: snapshot.generatedByUserId,
      scopeFilter: snapshot.scopeFilterJson,
      content: parsedContent,
    };
  }

  /**
   * List board pack snapshots
   */
  async listBoardPackSnapshots() {
    return await this.prisma.reportSnapshot.findMany({
      where: { reportCode: SchoolBoardPackService.REPORT_CODE },
      orderBy: { generatedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        reportCode: true,
        generatedByUserId: true,
        scopeFilterJson: true,
        generatedAt: true,
        rowCount: true,
      },
    });
  }
}
