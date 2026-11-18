import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { TeacherSubjectAssignmentService } from '../staff/teacher-subject-assignment.service.js';
import { ActorCode, Errors } from '@mafed/shared';
import type { StudentAttendanceEntry } from './daily-attendance.service.js';

export interface RecordPeriodAttendanceDto {
  academicYearId: string;
  sectionId: string;
  subjectId: string;
  periodNo: number;
  attendanceDate: string | Date;
  employeeId: string;
  entries: StudentAttendanceEntry[];
}

/**
 * Enterprise Subject Period Attendance Recording Service
 * Source Authority: MOD-07, BR-008, BR-017, TC-025
 *
 * Rules:
 * - BR-017: Teachers can only record attendance for their assigned sections and subjects
 * - Cannot record attendance for future dates
 * - Period attendance stores subjectId and periodNo
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class PeriodAttendanceService {
  private readonly logger = new Logger(PeriodAttendanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly teacherAssignment: TeacherSubjectAssignmentService,
  ) {}

  /**
   * Record period attendance for a subject class (TC-025)
   */
  async recordPeriodAttendance(dto: RecordPeriodAttendanceDto, recordedByUserId: string) {
    const attendanceDate = new Date(dto.attendanceDate);
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    if (attendanceDate > today) {
      throw Errors.validation('Cannot record attendance for future dates.');
    }

    if (dto.periodNo < 1 || dto.periodNo > 8) {
      throw Errors.validation('Period number must be between 1 and 8.');
    }

    // Verify Teacher Assignment Authority (BR-017)
    const isAuthorized = await this.teacherAssignment.isTeacherAssigned(
      dto.employeeId,
      dto.sectionId,
      dto.subjectId,
      dto.academicYearId,
    );

    if (!isAuthorized) {
      throw Errors.forbidden(
        'Teacher is not assigned to this section and subject for this academic year (BR-017).',
        'UNASSIGNED_TEACHER_ATTENDANCE',
      );
    }

    const section = await this.prisma.section.findUnique({
      where: { id: dto.sectionId },
    });

    if (!section) {
      throw Errors.notFound(`Section ${dto.sectionId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const records = [];

      for (const entry of dto.entries) {
        const existing = await tx.attendanceRecord.findFirst({
          where: {
            studentEnrollmentId: entry.studentEnrollmentId,
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            periodNo: dto.periodNo,
            attendanceDate,
          },
        });

        if (existing) {
          const updated = await tx.attendanceRecord.update({
            where: { id: existing.id },
            data: {
              status: entry.status,
              recordedByUserId,
            },
          });
          records.push(updated);
        } else {
          const created = await tx.attendanceRecord.create({
            data: {
              studentEnrollmentId: entry.studentEnrollmentId,
              sectionId: dto.sectionId,
              subjectId: dto.subjectId,
              periodNo: dto.periodNo,
              attendanceDate,
              status: entry.status,
              recordedByUserId,
            },
          });
          records.push(created);
        }
      }

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'AttendanceRecord',
          entityId: dto.sectionId,
          action: 'CREATE',
          actorCode: ActorCode.ACT_06, // Teacher
          afterState: {
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            periodNo: dto.periodNo,
            attendanceDate: attendanceDate.toISOString().split('T')[0],
            totalRecords: records.length,
          },
        },
        tx,
      );

      this.logger.log(
        `Recorded period ${dto.periodNo} attendance for section ${section.name} (${records.length} students)`,
      );

      return {
        sectionId: dto.sectionId,
        subjectId: dto.subjectId,
        periodNo: dto.periodNo,
        date: attendanceDate.toISOString().split('T')[0],
        totalRecorded: records.length,
      };
    });
  }

  /**
   * Get period attendance records
   */
  async getPeriodAttendance(
    sectionId: string,
    subjectId: string,
    periodNo: number,
    date: string | Date,
  ) {
    const attendanceDate = new Date(date);

    return await this.prisma.attendanceRecord.findMany({
      where: {
        sectionId,
        subjectId,
        periodNo,
        attendanceDate,
      },
      include: {
        studentEnrollment: {
          include: {
            student: {
              include: { person: true },
            },
          },
        },
      },
    });
  }
}
