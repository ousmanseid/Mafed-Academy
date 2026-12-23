import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { TimetableClashValidator } from './timetable-clash.validator.js';
import { TimetablePeriodService } from './timetable-period.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface AddTimetableSlotDto {
  timetableId: string;
  sectionId: string;
  subjectId: string;
  teacherEmployeeId: string;
  classroomId: string;
  dayOfWeek: number; // 1 (Mon) .. 5 (Fri)
  periodNo: number;  // 1 .. 8
}

/**
 * Enterprise Timetable Generation & Publishing Service
 * Source Authority: WF-05, BR-004, UC-20, IC-05
 *
 * Rules:
 * - Versioning: Timetables are versioned per (academicYear, term)
 * - Editing restricted to Draft status
 * - Every slot assignment is validated by TimetableClashValidator (IC-05)
 * - Publishing archives previous published version for the term
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class TimetableService {
  private readonly logger = new Logger(TimetableService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly clashValidator: TimetableClashValidator,
    private readonly periodService: TimetablePeriodService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  /**
   * Create a new draft timetable version (WF-05)
   */
  async createTimetable(academicYearId: string, termId: string, actorUserId: string) {
    const latest = await this.prisma.timetable.findFirst({
      where: { academicYearId, termId },
      orderBy: { versionNo: 'desc' },
    });

    const nextVersion = (latest?.versionNo || 0) + 1;

    const timetable = await this.prisma.timetable.create({
      data: {
        academicYearId,
        termId,
        versionNo: nextVersion,
        status: 'Draft',
      },
    });

    await this.audit.log({
      entityType: 'Timetable',
      entityId: timetable.id,
      action: 'CREATE',
      actorUserId,
      afterState: { academicYearId, termId, versionNo: nextVersion, status: 'Draft' },
    });

    this.logger.log(`Created draft timetable v${nextVersion} (${timetable.id})`);
    return timetable;
  }

  /**
   * Add a teaching slot to a draft timetable with clash verification (WF-05, IC-05, UC-20)
   */
  async addSlot(dto: AddTimetableSlotDto, actorUserId: string) {
    const timetable = await this.prisma.timetable.findUnique({
      where: { id: dto.timetableId },
    });

    if (!timetable) {
      throw Errors.notFound(`Timetable ${dto.timetableId} not found.`);
    }

    if (timetable.status !== 'Draft') {
      throw Errors.illegalState(
        `Cannot add slots to a timetable in '${timetable.status}' status (only Draft can be edited).`,
        'TIMETABLE_NOT_EDITABLE',
      );
    }

    // Period validation
    const period = this.periodService.getPeriodByNumber(dto.periodNo);
    if (period.isBreak) {
      throw Errors.validation(
        `Period ${dto.periodNo} is designated as a break (${period.name}) and cannot host classes.`,
      );
    }

    // Verify IC-05 (Teacher, Room, and Section clash checks)
    await this.clashValidator.assertNoClash(dto);

    // Format start and end time as DateTime on dummy date for DB Time storage
    const today = new Date().toISOString().split('T')[0];
    const startTime = new Date(`${today}T${period.startTime}:00Z`);
    const endTime = new Date(`${today}T${period.endTime}:00Z`);

    const slot = await this.prisma.timetableSlot.create({
      data: {
        timetableId: dto.timetableId,
        sectionId: dto.sectionId,
        subjectId: dto.subjectId,
        teacherEmployeeId: dto.teacherEmployeeId,
        classroomId: dto.classroomId,
        dayOfWeek: dto.dayOfWeek,
        periodNo: dto.periodNo,
        startTime,
        endTime,
      },
      include: {
        section: true,
        subject: true,
        classroom: true,
      },
    });

    await this.audit.log({
      entityType: 'TimetableSlot',
      entityId: slot.id,
      action: 'CREATE',
      actorUserId,
      afterState: {
        timetableId: dto.timetableId,
        sectionName: slot.section.name,
        subjectCode: slot.subject.code,
        dayOfWeek: dto.dayOfWeek,
        periodNo: dto.periodNo,
      },
    });

    this.logger.log(
      `Scheduled ${slot.subject.code} for ${slot.section.name} on Day ${dto.dayOfWeek}, Period ${dto.periodNo}`,
    );

    return slot;
  }

  /**
   * Publish a timetable version (WF-05)
   */
  async publishTimetable(timetableId: string, actorUserId: string) {
    const timetable = await this.prisma.timetable.findUnique({
      where: { id: timetableId },
      include: { timetableSlots: true },
    });

    if (!timetable) {
      throw Errors.notFound(`Timetable ${timetableId} not found.`);
    }

    if (timetable.timetableSlots.length === 0) {
      throw Errors.illegalState(
        'Cannot publish an empty timetable without scheduled slots.',
        'EMPTY_TIMETABLE',
      );
    }

    const published = await this.prisma.$transaction(async (tx) => {
      // Archive previously published timetable for this term
      await tx.timetable.updateMany({
        where: {
          academicYearId: timetable.academicYearId,
          termId: timetable.termId,
          // Only the same scope: a school-wide timetable never archives a grade's own timetable.
          gradeId: timetable.gradeId,
          status: 'Published',
        },
        data: { status: 'Archived' },
      });

      const pub = await tx.timetable.update({
        where: { id: timetableId },
        data: {
          status: 'Published',
          publishedAt: new Date(),
        },
      });

      await this.audit.log(
        {
          entityType: 'Timetable',
          entityId: timetableId,
          action: 'APPROVE',
          actorUserId,
          beforeState: { status: 'Draft' },
          afterState: { status: 'Published', versionNo: timetable.versionNo },
        },
        tx,
      );

      this.logger.log(`Published timetable v${timetable.versionNo} (${timetableId})`);
      return pub;
    });

    if (this.mailer && typeof this.mailer.sendTimetablePublishedEmail === 'function') {
      const sectionIds = [...new Set(timetable.timetableSlots.map((s) => s.sectionId).filter(Boolean))];
      const teacherEmpIds = [...new Set(timetable.timetableSlots.map((s) => s.teacherEmployeeId).filter(Boolean))];
      void this.notifyPublishedTimetable(published.id, published.versionNo, published.academicYearId, sectionIds, teacherEmpIds).catch(() => undefined);
    }
    return published;
  }

  private async notifyPublishedTimetable(
    timetableId: string,
    versionNo: number,
    academicYearId: string,
    sectionIds: string[],
    teacherEmpIds: string[],
  ) {
    if (!this.mailer) return;
    const recipients = new Map<string, string>();
    const add = (email?: string | null, name?: string | null) => {
      const e = email?.trim();
      if (e && !recipients.has(e.toLowerCase())) recipients.set(e.toLowerCase(), name?.trim() || 'Member');
    };
    const [teachers, enrollments] = await Promise.all([
      teacherEmpIds.length && typeof (this.prisma as any).employee?.findMany === 'function'
        ? this.prisma.employee.findMany({
            where: { id: { in: teacherEmpIds } },
            select: { person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } } },
            take: teacherEmpIds.length,
          })
        : Promise.resolve([]),
      sectionIds.length && typeof (this.prisma as any).studentEnrollment?.findMany === 'function'
        ? this.prisma.studentEnrollment.findMany({
            where: { academicYearId, sectionId: { in: sectionIds }, status: { in: ['Active', 'Repeating'] } },
            select: {
              student: {
                select: {
                  person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } },
                  parentStudentLinks: {
                    where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
                    select: {
                      guardian: {
                        select: { person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } } },
                      },
                    },
                  },
                },
              },
            },
            take: 500,
          })
        : Promise.resolve([]),
    ]);
    for (const t of teachers as any[]) {
      add(t.person?.userAccount?.email || t.person?.primaryEmail, `${t.person?.firstName ?? ''} ${t.person?.lastName ?? ''}`.trim() || 'Teacher');
    }
    for (const e of enrollments as any[]) {
      add(e.student?.person?.userAccount?.email || e.student?.person?.primaryEmail, `${e.student?.person?.firstName ?? ''} ${e.student?.person?.lastName ?? ''}`.trim() || 'Student');
      for (const l of e.student?.parentStudentLinks || []) {
        const gp = l.guardian?.person;
        add(gp?.userAccount?.email || gp?.primaryEmail, `${gp?.firstName ?? ''} ${gp?.lastName ?? ''}`.trim() || 'Parent / Guardian');
      }
    }
    const jobs = [...recipients.entries()].map(([toEmail, recipientName]) => () =>
      this.mailer!.sendTimetablePublishedEmail({
        toEmail,
        recipientName,
        scopeLabel: 'Published Class Timetable',
        versionNo,
        dedupeKey: `tt_pub_${timetableId}_${toEmail}`,
      }),
    );
    for (let i = 0; i < jobs.length; i += 4) {
      await Promise.allSettled(jobs.slice(i, i + 4).map((fn) => fn()));
    }
  }

  /**
   * Get timetable for a section
   */
  async getSectionTimetable(sectionId: string, timetableId?: string) {
    const targetTimetableId =
      timetableId ||
      (
        await this.prisma.timetable.findFirst({
          where: { status: 'Published' },
          orderBy: { publishedAt: 'desc' },
        })
      )?.id;

    if (!targetTimetableId) {
      return [];
    }

    return await this.prisma.timetableSlot.findMany({
      where: {
        timetableId: targetTimetableId,
        sectionId,
      },
      include: {
        subject: true,
        classroom: true,
      },
      orderBy: [{ dayOfWeek: 'asc' }, { periodNo: 'asc' }],
    });
  }
}
