import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateAcademicYearDto {
  code: string; // e.g., '2026-2027'
  name: string;
  startDate: string | Date;
  endDate: string | Date;
  isCurrent?: boolean;
}

export interface CreateTermDto {
  academicYearId: string;
  name: string; // e.g. 'Semester 1'
  sequenceNo: number;
  startDate: string | Date;
  endDate: string | Date;
}

/**
 * Enterprise Academic Year & Term Management Service
 * Source Authority: MOD-04, BR-015, TC-020
 *
 * Rules:
 * - BR-015: Single active/current academic year constraint (isCurrent = true is mutually exclusive)
 * - Start date must strictly precede end date
 * - Terms must lie within their parent academic year date boundaries
 * - Unique sequence numbers for terms within the same academic year
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class AcademicYearService {
  private readonly logger = new Logger(AcademicYearService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Create a new academic year (MOD-04, BR-015, TC-020)
   */
  async createAcademicYear(dto: CreateAcademicYearDto, actorUserId: string) {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    if (startDate >= endDate) {
      throw Errors.validation('Academic year start date must precede end date.');
    }

    const existingCode = await this.prisma.academicYear.findUnique({
      where: { code: dto.code },
    });

    if (existingCode) {
      throw Errors.conflict(
        `Academic year with code '${dto.code}' already exists.`,
        'DUPLICATE_ACADEMIC_YEAR_CODE',
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      // If marking as current, reset any previous current year (BR-015)
      if (dto.isCurrent) {
        await tx.academicYear.updateMany({
          where: { isCurrent: true },
          data: { isCurrent: false },
        });
      }

      const academicYear = await tx.academicYear.create({
        data: {
          code: dto.code,
          name: dto.name,
          startDate,
          endDate,
          isCurrent: dto.isCurrent ?? false,
          status: 'Active',
        },
      });

      // Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'AcademicYear',
          entityId: academicYear.id,
          action: 'CREATE',
          actorCode: ActorCode.ACT_02, // Director / Academic VP
          afterState: {
            code: dto.code,
            name: dto.name,
            isCurrent: academicYear.isCurrent,
          },
        },
        tx,
      );

      this.logger.log(`Created academic year '${academicYear.code}' (${academicYear.id})`);
      return academicYear;
    });
  }

  /**
   * Set an academic year as current (BR-015, TC-020)
   */
  async setCurrentAcademicYear(academicYearId: string, actorUserId: string) {
    const year = await this.prisma.academicYear.findUnique({
      where: { id: academicYearId },
    });

    if (!year) {
      throw Errors.notFound(`Academic year ${academicYearId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      // Clear previous current flags
      await tx.academicYear.updateMany({
        where: { isCurrent: true },
        data: { isCurrent: false },
      });

      const updated = await tx.academicYear.update({
        where: { id: academicYearId },
        data: { isCurrent: true, status: 'Active' },
      });

      await this.audit.log(
        {
          entityType: 'AcademicYear',
          entityId: academicYearId,
          action: 'UPDATE',
          actorCode: ActorCode.ACT_02,
          afterState: { isCurrent: true, code: year.code },
        },
        tx,
      );

      this.logger.log(`Set academic year '${year.code}' as current.`);
      return updated;
    });
  }

  /**
   * Get current active academic year
   */
  async getCurrentAcademicYear() {
    const current = await this.prisma.academicYear.findFirst({
      where: { isCurrent: true },
      include: { terms: { orderBy: { sequenceNo: 'asc' } } },
    });

    if (!current) {
      throw Errors.notFound('No current active academic year configured.');
    }

    return current;
  }

  /**
   * Create a term/semester within an academic year (MOD-04)
   */
  async createTerm(dto: CreateTermDto, actorUserId: string) {
    const academicYear = await this.prisma.academicYear.findUnique({
      where: { id: dto.academicYearId },
    });

    if (!academicYear) {
      throw Errors.notFound(`Academic year ${dto.academicYearId} not found.`);
    }

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    if (startDate >= endDate) {
      throw Errors.validation('Term start date must precede end date.');
    }

    // Term must fall inside academic year dates
    if (startDate < academicYear.startDate || endDate > academicYear.endDate) {
      throw Errors.validation(
        `Term dates (${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}) must be within academic year dates (${academicYear.startDate.toISOString().split('T')[0]} to ${academicYear.endDate.toISOString().split('T')[0]}).`,
      );
    }

    // Check unique sequence number in this academic year
    const existingSeq = await this.prisma.term.findUnique({
      where: {
        academicYearId_sequenceNo: {
          academicYearId: dto.academicYearId,
          sequenceNo: dto.sequenceNo,
        },
      },
    });

    if (existingSeq) {
      throw Errors.conflict(
        `Term with sequence number ${dto.sequenceNo} already exists in academic year '${academicYear.code}'.`,
        'DUPLICATE_TERM_SEQUENCE',
      );
    }

    const term = await this.prisma.term.create({
      data: {
        academicYearId: dto.academicYearId,
        name: dto.name,
        sequenceNo: dto.sequenceNo,
        startDate,
        endDate,
      },
    });

    await this.audit.log({
      entityType: 'Term',
      entityId: term.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_02,
      afterState: {
        academicYearId: dto.academicYearId,
        name: dto.name,
        sequenceNo: dto.sequenceNo,
      },
    });

    this.logger.log(`Created term '${term.name}' for academic year ${academicYear.code}`);
    return term;
  }
}
