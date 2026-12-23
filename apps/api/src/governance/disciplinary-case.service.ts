import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';

export type DisciplinarySeverity = 'Minor' | 'Moderate' | 'Major' | 'Severe';
export type DisciplinaryStatus =
  | 'Open'
  | 'Investigating'
  | 'HearingScheduled'
  | 'DecisionMade'
  | 'Appealed'
  | 'Closed';

export interface RecordDisciplinaryCaseDto {
  studentId: string;
  academicYearId: string;
  summary: string;
  severity: DisciplinarySeverity;
}

export interface TransitionCaseStatusDto {
  caseId: string;
  newStatus: DisciplinaryStatus;
  notes?: string;
}

/**
 * Enterprise Disciplinary Case Management Service (MOD-11, WF-17)
 * Source Authority: ARCHITECTURE.md, WF-17, ACT-03, ACT-04, ACT-10
 *
 * Rules:
 * - Formal disciplinary case lifecycle: Open -> Investigating -> HearingScheduled -> DecisionMade -> Closed
 * - Severe cases require Director/Head of Grade notification and governance review
 * - Complete audit trail of all disciplinary records and transitions
 */
@Injectable()
export class DisciplinaryCaseService {
  private readonly logger = new Logger(DisciplinaryCaseService.name);

  public static readonly ALLOWED_SEVERITIES: DisciplinarySeverity[] = [
    'Minor',
    'Moderate',
    'Major',
    'Severe',
  ];

  public static readonly ALLOWED_STATUSES: DisciplinaryStatus[] = [
    'Open',
    'Investigating',
    'HearingScheduled',
    'DecisionMade',
    'Appealed',
    'Closed',
  ];

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Record a new disciplinary incident case (WF-17)
   */
  async recordCase(dto: RecordDisciplinaryCaseDto, recordedByUserId: string) {
    if (!DisciplinaryCaseService.ALLOWED_SEVERITIES.includes(dto.severity)) {
      throw Errors.validation(`Invalid disciplinary severity '${dto.severity}'.`);
    }

    if (!dto.summary || dto.summary.trim().length < 10) {
      throw Errors.validation('Disciplinary incident summary must be at least 10 characters.');
    }

    const [student, academicYear] = await Promise.all([
      this.prisma.student.findUnique({
        where: { id: dto.studentId },
        include: { person: true },
      }),
      this.prisma.academicYear.findUnique({
        where: { id: dto.academicYearId },
      }),
    ]);

    if (!student) {
      throw Errors.notFound(`Student ${dto.studentId} not found.`);
    }

    if (!academicYear) {
      throw Errors.notFound(`Academic year ${dto.academicYearId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const disciplinaryCase = await tx.disciplinaryCase.create({
        data: {
          studentId: dto.studentId,
          academicYearId: dto.academicYearId,
          summary: dto.summary.trim(),
          severity: dto.severity,
          status: 'Open',
          recordedByUserId,
        },
      });

      await this.audit.log(
        {
          actorUserId: recordedByUserId,
          action: 'DISCIPLINARY_CASE_RECORDED',
          entityType: 'DisciplinaryCase',
          entityId: disciplinaryCase.id,
          details: {
            studentId: dto.studentId,
            academicYearId: dto.academicYearId,
            severity: dto.severity,
            summary: dto.summary,
          },
        },
        tx,
      );

      this.logger.log(
        `Recorded disciplinary case ${disciplinaryCase.id} for student ${dto.studentId} (Severity: ${dto.severity})`,
      );

      return disciplinaryCase;
    });
  }

  /**
   * Transition disciplinary case through lifecycle (WF-17)
   */
  async transitionStatus(dto: TransitionCaseStatusDto, actorUserId: string) {
    if (!DisciplinaryCaseService.ALLOWED_STATUSES.includes(dto.newStatus)) {
      throw Errors.validation(`Invalid disciplinary status '${dto.newStatus}'.`);
    }

    const existingCase = await this.prisma.disciplinaryCase.findUnique({
      where: { id: dto.caseId },
      include: {
        student: {
          include: { person: true },
        },
      },
    });

    if (!existingCase) {
      throw Errors.notFound(`Disciplinary case ${dto.caseId} not found.`);
    }

    if (existingCase.status === 'Closed' && dto.newStatus !== 'Appealed') {
      throw Errors.illegalState(
        'Cannot transition a Closed disciplinary case unless an Appeal is lodged.',
        'CASE_ALREADY_CLOSED',
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const previousStatus = existingCase.status;
      const updatedCase = await tx.disciplinaryCase.update({
        where: { id: dto.caseId },
        data: {
          status: dto.newStatus,
        },
      });

      await this.audit.log(
        {
          actorUserId,
          action: 'DISCIPLINARY_CASE_STATUS_TRANSITIONED',
          entityType: 'DisciplinaryCase',
          entityId: updatedCase.id,
          details: {
            previousStatus,
            newStatus: dto.newStatus,
            notes: dto.notes,
            studentId: existingCase.studentId,
          },
        },
        tx,
      );

      this.logger.log(
        `Disciplinary case ${dto.caseId} transitioned from ${previousStatus} to ${dto.newStatus}`,
      );

      return updatedCase;
    });
  }

  /**
   * Retrieve case by ID with student relations
   */
  async getCaseById(caseId: string) {
    const disciplinaryCase = await this.prisma.disciplinaryCase.findUnique({
      where: { id: caseId },
      include: {
        student: {
          include: { person: true },
        },
      },
    });

    if (!disciplinaryCase) {
      throw Errors.notFound(`Disciplinary case ${caseId} not found.`);
    }

    return disciplinaryCase;
  }

  /**
   * List all disciplinary cases for a specific student
   */
  async listStudentCases(studentId: string) {
    return await this.prisma.disciplinaryCase.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * List disciplinary cases with optional filters
   */
  async listCases(filter?: {
    academicYearId?: string;
    severity?: DisciplinarySeverity;
    status?: DisciplinaryStatus;
  }) {
    return await this.prisma.disciplinaryCase.findMany({
      where: {
        academicYearId: filter?.academicYearId,
        severity: filter?.severity,
        status: filter?.status,
      },
      include: {
        student: {
          include: { person: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
