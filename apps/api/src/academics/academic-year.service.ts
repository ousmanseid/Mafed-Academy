import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateAcademicYearDto {
  code: string;
  name: string;
  startDate: string | Date;
  endDate: string | Date;
  isCurrent?: boolean;
  status?: string;
  autoCreateSemesters?: boolean;
}

export interface UpdateAcademicYearDto {
  code?: string;
  name?: string;
  startDate?: string | Date;
  endDate?: string | Date;
  isCurrent?: boolean;
  status?: 'Planned' | 'Active' | 'Closed' | string;
}

export interface CreateTermDto {
  academicYearId: string;
  name: string;
  sequenceNo: number;
  startDate: string | Date;
  endDate: string | Date;
}

@Injectable()
export class AcademicYearService {
  private readonly logger = new Logger(AcademicYearService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async listAcademicYears() {
    return await this.prisma.academicYear.findMany({
      include: {
        terms: { orderBy: { sequenceNo: 'asc' } },
        _count: { select: { sections: true, curricula: true } },
      },
      orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
    });
  }

  async createAcademicYear(dto: CreateAcademicYearDto, actorUserId: string) {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      throw Errors.validation('Academic year start and end dates must be valid dates.');
    }

    if (startDate >= endDate) {
      throw Errors.validation('Academic year start date must strictly precede end date.');
    }

    const existing = await this.prisma.academicYear.findUnique({
      where: { code: dto.code.trim() },
    });

    if (existing) {
      throw Errors.conflict(
        `Academic year with code '${dto.code}' already exists.`,
        'DUPLICATE_ACADEMIC_YEAR',
      );
    }

    await this.assertNoOverlap(startDate, endDate);

    const created = await this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent) {
        await tx.academicYear.updateMany({
          where: { isCurrent: true },
          data: { isCurrent: false },
        });
      }

      const ay = await tx.academicYear.create({
        data: {
          code: dto.code.trim(),
          name: dto.name.trim(),
          startDate,
          endDate,
          isCurrent: dto.isCurrent ?? false,
          status: dto.status || 'Active',
        },
      });

      if (dto.autoCreateSemesters && (tx as any).term?.createMany) {
        const midpointMs = startDate.getTime() + Math.floor((endDate.getTime() - startDate.getTime()) / 2);
        const sem1End = new Date(midpointMs);
        const sem2Start = new Date(midpointMs + 24 * 60 * 60 * 1000);
        await tx.term.createMany({
          data: [
            {
              academicYearId: ay.id,
              name: 'Semester 1',
              sequenceNo: 1,
              startDate,
              endDate: sem1End > startDate ? sem1End : endDate,
            },
            {
              academicYearId: ay.id,
              name: 'Semester 2',
              sequenceNo: 2,
              startDate: sem2Start < endDate ? sem2Start : sem1End,
              endDate,
            },
          ],
        });
      }

      await this.audit.log(
        {
          entityType: 'AcademicYear',
          entityId: ay.id,
          action: 'CREATE',
          actorCode: ActorCode.ACT_04,
          actorUserId,
          afterState: {
            code: ay.code,
            name: ay.name,
            isCurrent: ay.isCurrent,
            status: ay.status,
          },
        },
        tx,
      );

      return ay;
    });

    this.realtime?.publish({ domain: 'academics', action: 'ACADEMIC_YEAR_CREATED', actorCode: ActorCode.ACT_04 });
    return created;
  }

  /** Promotion goes to a year that starts later, so two years must never share dates. */
  private async assertNoOverlap(startDate: Date, endDate: Date, exceptId?: string) {
    const other = await this.prisma.academicYear.findFirst({
      where: { startDate: { lte: endDate }, endDate: { gte: startDate }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { name: true, startDate: true, endDate: true },
    });
    if (!other) return;
    const day = (d: Date) => d.toISOString().slice(0, 10);
    throw Errors.conflict(`These dates overlap ${other.name} (${day(other.startDate)} to ${day(other.endDate)}). Check the start and end dates.`, 'ACADEMIC_YEAR_OVERLAP');
  }

  async updateAcademicYear(id: string, dto: UpdateAcademicYearDto, actorUserId: string) {
    const existing = await this.prisma.academicYear.findUnique({ where: { id } });
    if (!existing) {
      throw Errors.notFound(`Academic year ${id} not found.`);
    }

    const startDate = dto.startDate ? new Date(dto.startDate) : existing.startDate;
    const endDate = dto.endDate ? new Date(dto.endDate) : existing.endDate;
    if (startDate >= endDate) {
      throw Errors.validation('Academic year start date must strictly precede end date.');
    }
    if (startDate.getTime() !== existing.startDate?.getTime() || endDate.getTime() !== existing.endDate?.getTime()) await this.assertNoOverlap(startDate, endDate, id);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent === true) {
        await tx.academicYear.updateMany({
          where: { isCurrent: true, id: { not: id } },
          data: { isCurrent: false },
        });
      }

      const saved = await tx.academicYear.update({
        where: { id },
        data: {
          ...(dto.code ? { code: dto.code.trim() } : {}),
          ...(dto.name ? { name: dto.name.trim() } : {}),
          startDate,
          endDate,
          ...(dto.isCurrent !== undefined ? { isCurrent: dto.isCurrent } : {}),
          ...(dto.status ? { status: dto.status } : {}),
        },
        include: { terms: { orderBy: { sequenceNo: 'asc' } } },
      });

      await this.audit.log(
        {
          entityType: 'AcademicYear',
          entityId: id,
          action: 'UPDATE',
          actorCode: ActorCode.ACT_04,
          actorUserId,
          beforeState: {
            code: existing.code,
            name: existing.name,
            status: existing.status,
            isCurrent: existing.isCurrent,
          },
          afterState: {
            code: saved.code,
            name: saved.name,
            status: saved.status,
            isCurrent: saved.isCurrent,
          },
        },
        tx,
      );

      return saved;
    });

    this.realtime?.publish({ domain: 'academics', action: 'ACADEMIC_YEAR_UPDATED', actorCode: ActorCode.ACT_04 });
    return updated;
  }

  async setCurrentAcademicYear(academicYearId: string, actorUserId: string) {
    const target = await this.prisma.academicYear.findUnique({
      where: { id: academicYearId },
    });

    if (!target) {
      throw Errors.notFound(`Academic year ${academicYearId} not found.`);
    }

    const result = await this.prisma.$transaction(async (tx) => {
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
          actorCode: ActorCode.ACT_04,
          actorUserId,
          beforeState: { isCurrent: target.isCurrent },
          afterState: { isCurrent: true, code: updated.code },
        },
        tx,
      );

      return updated;
    });

    this.realtime?.publish({ domain: 'academics', action: 'ACADEMIC_YEAR_SET_CURRENT', actorCode: ActorCode.ACT_04 });
    return result;
  }

  async activateAcademicYear(academicYearId: string, makeCurrent: boolean, actorUserId: string) {
    return await this.updateAcademicYear(
      academicYearId,
      { status: 'Active', ...(makeCurrent ? { isCurrent: true } : {}) },
      actorUserId,
    );
  }

  async closeAcademicYear(academicYearId: string, actorUserId: string) {
    return await this.updateAcademicYear(
      academicYearId,
      { status: 'Closed', isCurrent: false },
      actorUserId,
    );
  }

  async getCurrentAcademicYear() {
    const current = await this.prisma.academicYear.findFirst({
      where: { isCurrent: true },
      include: {
        terms: {
          orderBy: { sequenceNo: 'asc' },
        },
      },
    });

    if (!current) {
      throw Errors.notFound('No current active academic year is configured.');
    }

    return current;
  }

  async createTerm(dto: CreateTermDto, actorUserId: string) {
    const [academicYear, existingSeq] = await Promise.all([
      this.prisma.academicYear.findUnique({
        where: { id: dto.academicYearId },
      }),
      this.prisma.term.findUnique({
        where: {
          academicYearId_sequenceNo: {
            academicYearId: dto.academicYearId,
            sequenceNo: dto.sequenceNo,
          },
        },
      }),
    ]);

    if (!academicYear) {
      throw Errors.notFound(`Academic year ${dto.academicYearId} not found.`);
    }

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    if (startDate >= endDate) {
      throw Errors.validation('Term start date must precede end date.');
    }

    const ayStart = new Date(academicYear.startDate);
    const ayEnd = new Date(academicYear.endDate);

    if (startDate < ayStart || endDate > ayEnd) {
      throw Errors.validation('Term dates must fall within the academic year boundaries.');
    }



    if (existingSeq) {
      throw Errors.conflict(
        `Term sequence ${dto.sequenceNo} already exists for academic year ${academicYear.code}.`,
      );
    }

    const term = await this.prisma.term.create({
      data: {
        academicYearId: dto.academicYearId,
        name: dto.name.trim(),
        sequenceNo: dto.sequenceNo,
        startDate,
        endDate,
      },
    });

    await this.audit.log({
      entityType: 'Term',
      entityId: term.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_04,
      actorUserId,
      afterState: {
        academicYearId: dto.academicYearId,
        name: term.name,
        sequenceNo: term.sequenceNo,
        academicYear: academicYear.code,
      },
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'academics', action: 'TERM_CREATED', actorCode: ActorCode.ACT_04 });
    this.realtime?.publish({ domain: 'results', action: 'TERM_CREATED', actorCode: ActorCode.ACT_04 });
    return term;
  }

  /**
   * Ensures an existing Academic Year has standard Semester 1 (sequence 1) and Semester 2 (sequence 2)
   * terms so Examinations, Assignments, and Mark Entry can be configured cleanly without recreating the year.
   */
  async ensureStandardSemesters(academicYearId: string, actorUserId: string) {
    const academicYear = await this.prisma.academicYear.findUnique({
      where: { id: academicYearId },
      include: { terms: { orderBy: { sequenceNo: 'asc' } } },
    });
    if (!academicYear) {
      throw Errors.notFound(`Academic year ${academicYearId} not found.`);
    }
    if (academicYear.status === 'Closed' || academicYear.status === 'Archived') {
      throw Errors.conflict('Cannot add terms to a closed academic year.');
    }

    const existingSeqs = new Set(academicYear.terms.map((t) => t.sequenceNo));
    const startDate = new Date(academicYear.startDate);
    const endDate = new Date(academicYear.endDate);
    const midpointMs = startDate.getTime() + Math.floor((endDate.getTime() - startDate.getTime()) / 2);
    const sem1End = new Date(midpointMs);
    const sem2Start = new Date(midpointMs + 24 * 60 * 60 * 1000);

    const toCreate: Array<{
      academicYearId: string;
      name: string;
      sequenceNo: number;
      startDate: Date;
      endDate: Date;
    }> = [];
    if (!existingSeqs.has(1)) {
      toCreate.push({
        academicYearId: academicYear.id,
        name: 'Semester 1',
        sequenceNo: 1,
        startDate,
        endDate: sem1End > startDate ? sem1End : endDate,
      });
    }
    if (!existingSeqs.has(2)) {
      toCreate.push({
        academicYearId: academicYear.id,
        name: 'Semester 2',
        sequenceNo: 2,
        startDate: sem2Start < endDate ? sem2Start : sem1End,
        endDate,
      });
    }

    if (toCreate.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        if (typeof (tx.term as any).createMany === 'function') {
          await tx.term.createMany({ data: toCreate, skipDuplicates: true });
        } else {
          await Promise.all(toCreate.map((item) => tx.term.create({ data: item })));
        }
        await this.audit.log(
          {
            entityType: 'AcademicYear',
            entityId: academicYear.id,
            action: 'STANDARD_SEMESTERS_CREATED',
            actorCode: ActorCode.ACT_04,
            actorUserId,
            afterState: {
              academicYear: academicYear.code,
              created: toCreate.map((c) => c.name),
            },
          },
          tx,
        );
      });
      bumpSyncEpoch('academics');
      bumpSyncEpoch('results');
      this.realtime?.publish({ domain: 'academics', action: 'TERM_CREATED', actorCode: ActorCode.ACT_04 });
      this.realtime?.publish({ domain: 'results', action: 'TERM_CREATED', actorCode: ActorCode.ACT_04 });
    }

    const terms = await this.prisma.term.findMany({
      where: { academicYearId: academicYear.id },
      orderBy: { sequenceNo: 'asc' },
      take: 20,
    });
    return {
      academicYearId: academicYear.id,
      added: toCreate.length,
      terms,
    };
  }
}
