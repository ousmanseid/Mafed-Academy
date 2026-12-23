import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export type MafedAttendanceStatus =
  | 'Present'
  | 'AbsentUnexcused'
  | 'AbsentExcused'
  | 'Late'
  | 'PartialDay'
  | 'PendingReview';

export interface StudentAttendanceEntry {
  studentEnrollmentId: string;
  status: MafedAttendanceStatus;
}

export interface RecordDailyAttendanceDto {
  sectionId: string;
  attendanceDate: string | Date;
  entries: StudentAttendanceEntry[];
}

/**
 * Enterprise Daily Homeroom Attendance Recording Service
 * Source Authority: MOD-07, BR-008, WF-06, TC-024
 *
 * Rules:
 * - Cannot record attendance for future dates
 * - Daily attendance has subjectId = null and periodNo = null
 * - Batch recording for all enrolled active students in a section
 * - Status must be one of: Present, AbsentUnexcused, AbsentExcused, Late
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class DailyAttendanceService {
  private readonly logger = new Logger(DailyAttendanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Record batch daily homeroom attendance for a section (WF-06, TC-024)
   */
  async recordDailyAttendance(dto: RecordDailyAttendanceDto, recordedByUserId: string) {
    const attendanceDate = new Date(dto.attendanceDate);
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    if (attendanceDate > today) {
      throw Errors.validation('Cannot record attendance for future dates.');
    }

    if (!dto.entries || dto.entries.length === 0) {
      throw Errors.validation('Attendance entries cannot be empty.');
    }

    const section = await this.prisma.section.findUnique({
      where: { id: dto.sectionId },
    });

    if (!section) {
      throw Errors.notFound(`Section ${dto.sectionId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const records: any[] = [];
      const enrollmentIds = dto.entries.map((e) => e.studentEnrollmentId);
      const canBatchLookup = typeof (tx.attendanceRecord as any).findMany === 'function';
      const existingRows = canBatchLookup
        ? await (tx.attendanceRecord as any).findMany({
            where: {
              sectionId: dto.sectionId,
              attendanceDate,
              periodNo: null,
              subjectId: null,
              studentEnrollmentId: { in: enrollmentIds },
            },
          })
        : null;
      const existingByEnrollment = Array.isArray(existingRows)
        ? new Map<string, any>(existingRows.map((r: any) => [r.studentEnrollmentId, r]))
        : null;

      if (existingByEnrollment) {
        const toCreate: Array<Record<string, any>> = [];
        const toUpdate: Array<{ existing: any; entry: any }> = [];
        for (const entry of dto.entries) {
          const existing = existingByEnrollment.get(entry.studentEnrollmentId);
          if (existing) {
            toUpdate.push({ existing, entry });
          } else {
            toCreate.push({
              studentEnrollmentId: entry.studentEnrollmentId,
              sectionId: dto.sectionId,
              attendanceDate,
              status: entry.status,
              recordedByUserId,
              periodNo: null,
              subjectId: null,
            });
          }
        }

        if (toCreate.length > 0) {
          if (typeof (tx.attendanceRecord as any).createManyAndReturn === 'function') {
            const createdRows = await (tx.attendanceRecord as any).createManyAndReturn({
              data: toCreate,
            });
            records.push(...createdRows);
          } else {
            const createdRows = await Promise.all(
              toCreate.map((data) => tx.attendanceRecord.create({ data: data as any })),
            );
            records.push(...createdRows);
          }
        }

        const updateIds = toUpdate.map(({ existing }) => existing.id as string);
        const canBatchUpdate =
          typeof (tx as any).$queryRaw === 'function' &&
          typeof (tx as any).attendanceCorrection?.createMany === 'function' &&
          new Set(updateIds).size === updateIds.length;
        if (toUpdate.length > 0 && canBatchUpdate) {
          // One statement for every changed register row and one for their corrections.
          const statuses = toUpdate.map(({ entry }) => entry.status as string);
          const updatedRows = await (tx as any).$queryRaw`
            UPDATE attendance_record AS ar
            SET status = u.status, recorded_by_user_id = ${recordedByUserId}::uuid
            FROM UNNEST(${updateIds}::text[], ${statuses}::text[]) AS u(id, status)
            WHERE ar.id = u.id::uuid
            RETURNING ar.id`;
          records.push(...updatedRows);
          const corrections = toUpdate
            .filter(({ existing, entry }) => existing.status !== entry.status)
            .map(({ existing, entry }) => ({
              attendanceRecordId: existing.id,
              previousStatus: existing.status,
              correctedStatus: entry.status,
              reason: 'Updated via daily attendance roll-call session',
              approvedByUserId: recordedByUserId,
            }));
          if (corrections.length > 0) await (tx as any).attendanceCorrection.createMany({ data: corrections });
        } else if (toUpdate.length > 0) {
          const updatedRows = await Promise.all(
            toUpdate.map(async ({ existing, entry }) => {
              const updated = await tx.attendanceRecord.update({
                where: { id: existing.id },
                data: { status: entry.status, recordedByUserId },
              });
              if (
                existing.status !== entry.status &&
                typeof (tx as any).attendanceCorrection?.create === 'function'
              ) {
                await (tx as any).attendanceCorrection.create({
                  data: {
                    attendanceRecordId: existing.id,
                    previousStatus: existing.status,
                    correctedStatus: entry.status,
                    reason: 'Updated via daily attendance roll-call session',
                    approvedByUserId: recordedByUserId,
                  },
                });
              }
              return updated;
            }),
          );
          records.push(...updatedRows);
        }
      } else {
        for (const entry of dto.entries) {
          const existing = await tx.attendanceRecord.findFirst({
            where: {
              studentEnrollmentId: entry.studentEnrollmentId,
              sectionId: dto.sectionId,
              attendanceDate,
              periodNo: null,
              subjectId: null,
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
            if (
              existing.status !== entry.status &&
              typeof (tx as any).attendanceCorrection?.create === 'function'
            ) {
              await (tx as any).attendanceCorrection.create({
                data: {
                  attendanceRecordId: existing.id,
                  previousStatus: existing.status,
                  correctedStatus: entry.status,
                  reason: 'Updated via daily attendance roll-call session',
                  approvedByUserId: recordedByUserId,
                },
              });
            }
            records.push(updated);
          } else {
            const created = await tx.attendanceRecord.create({
              data: {
                studentEnrollmentId: entry.studentEnrollmentId,
                sectionId: dto.sectionId,
                attendanceDate,
                status: entry.status,
                recordedByUserId,
                periodNo: null,
                subjectId: null,
              },
            });
            records.push(created);
          }
        }
      }

      // Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'AttendanceRecord',
          entityId: dto.sectionId,
          action: 'CREATE',
          actorCode: ActorCode.ACT_08, // Teacher / Homeroom Advisor (was mislabelled as ACT-06 HR Officer)
          afterState: {
            sectionId: dto.sectionId,
            attendanceDate: attendanceDate.toISOString().split('T')[0],
            totalRecords: records.length,
            present: dto.entries.filter((e) => e.status === 'Present').length,
            absent: dto.entries.filter((e) => e.status.startsWith('Absent')).length,
            late: dto.entries.filter((e) => e.status === 'Late').length,
          },
        },
        tx,
      );

      this.logger.log(
        `Recorded daily attendance for section ${section.name} on ${attendanceDate.toISOString().split('T')[0]} (${records.length} students)`,
      );

      return {
        sectionId: dto.sectionId,
        date: attendanceDate.toISOString().split('T')[0],
        totalRecorded: records.length,
        summary: {
          present: dto.entries.filter((e) => e.status === 'Present').length,
          absent: dto.entries.filter((e) => e.status.startsWith('Absent')).length,
          late: dto.entries.filter((e) => e.status === 'Late').length,
        },
      };
    });
  }

  /**
   * Get daily attendance records for a section on a given date
   */
  async getDailyAttendance(sectionId: string, date: string | Date) {
    const attendanceDate = new Date(date);

    return await this.prisma.attendanceRecord.findMany({
      where: {
        sectionId,
        attendanceDate,
        periodNo: null,
        subjectId: null,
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
