import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { TeacherSubjectAssignmentService } from '../staff/teacher-subject-assignment.service.js';
import { ActorCode, Errors, OutboxEventType } from '@mafed/shared';
import { OutboxService } from '../events/outbox.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import type { StudentAttendanceEntry } from './daily-attendance.service.js';
import { eager } from '../academic-ops/eager.js';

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
    private readonly outbox: OutboxService,
    @Optional() private readonly mailer?: IamMailerService,
  ) { }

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

    const section$ = eager(() =>
      this.prisma.section.findUnique({
        where: { id: dto.sectionId },
      }),
    );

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

    const section = await section$;

    if (!section) {
      throw Errors.notFound(`Section ${dto.sectionId} not found.`);
    }

    const txResult = await this.prisma.$transaction(async (tx) => {
      const records: any[] = [];
      const enrollmentIds = dto.entries.map((e) => e.studentEnrollmentId);
      const canBatchLookup = typeof (tx.attendanceRecord as any).findMany === 'function';
      const existingRows = canBatchLookup
        ? await (tx.attendanceRecord as any).findMany({
          where: {
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            periodNo: dto.periodNo,
            attendanceDate,
            studentEnrollmentId: { in: enrollmentIds },
          },
          take: Math.max(enrollmentIds.length, 1),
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
              subjectId: dto.subjectId,
              periodNo: dto.periodNo,
              attendanceDate,
              status: entry.status,
              recordedByUserId,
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

        if (toUpdate.length > 0) {
          const correctionsToCreate: Array<{
            attendanceRecordId: string;
            previousStatus: string;
            correctedStatus: string;
            reason: string;
            approvedByUserId: string;
          }> = [];
          for (const { existing, entry } of toUpdate) {
            if (existing.status !== entry.status) {
              correctionsToCreate.push({
                attendanceRecordId: existing.id,
                previousStatus: existing.status,
                correctedStatus: entry.status,
                reason: 'Updated via period attendance roll-call session',
                approvedByUserId: recordedByUserId,
              });
            }
          }

          if (typeof (tx as any).$queryRaw === 'function') {
            const ids = toUpdate.map(({ existing }) => existing.id);
            const statuses = toUpdate.map(({ entry }) => entry.status);
            const updatedRows = await (tx as any).$queryRaw`
              UPDATE attendance_record AS ar
              SET status = u.status, recorded_by_user_id = ${recordedByUserId}::uuid
              FROM UNNEST(${ids}::text[], ${statuses}::text[]) AS u(id, status)
              WHERE ar.id = u.id::uuid
              RETURNING
                ar.id,
                ar.student_enrollment_id AS "studentEnrollmentId",
                ar.section_id AS "sectionId",
                ar.subject_id AS "subjectId",
                ar.attendance_date AS "attendanceDate",
                ar.period_no AS "periodNo",
                ar.status,
                ar.recorded_by_user_id AS "recordedByUserId",
                ar.created_at AS "createdAt"`;
            records.push(...updatedRows);
          } else {
            const updatedRows = await Promise.all(
              toUpdate.map(({ existing, entry }) =>
                tx.attendanceRecord.update({
                  where: { id: existing.id },
                  data: { status: entry.status, recordedByUserId },
                }),
              ),
            );
            records.push(...updatedRows);
          }

          if (correctionsToCreate.length > 0) {
            if (typeof (tx as any).attendanceCorrection?.createMany === 'function') {
              await (tx as any).attendanceCorrection.createMany({ data: correctionsToCreate });
            } else if (typeof (tx as any).attendanceCorrection?.create === 'function') {
              await Promise.all(
                correctionsToCreate.map((data) => (tx as any).attendanceCorrection.create({ data })),
              );
            }
          }
        }
      } else {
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
            if (
              existing.status !== entry.status &&
              typeof (tx as any).attendanceCorrection?.create === 'function'
            ) {
              await (tx as any).attendanceCorrection.create({
                data: {
                  attendanceRecordId: existing.id,
                  previousStatus: existing.status,
                  correctedStatus: entry.status,
                  reason: 'Updated via period attendance roll-call session',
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
      }

      // BR-010: absence alerts are durable outbox events consumed by the
      // notification worker. They are not fabricated UI messages.
      const absentEnrollmentIds = dto.entries
        .filter((entry) => entry.status === 'AbsentUnexcused' || entry.status === 'AbsentExcused')
        .map((entry) => entry.studentEnrollmentId);
      if (absentEnrollmentIds.length > 0) {
        await this.outbox.emit(
          {
            eventType: OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
            aggregateType: 'AttendanceRecord',
            aggregateId: dto.sectionId,
            payload: {
              alertType: 'STUDENT_ABSENCE',
              sectionId: dto.sectionId,
              subjectId: dto.subjectId,
              periodNo: dto.periodNo,
              attendanceDate: attendanceDate.toISOString().split('T')[0],
              studentEnrollmentIds: absentEnrollmentIds,
              recordedByUserId,
              occurredAt: new Date().toISOString(),
            },
          },
          tx
        );
      }

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'AttendanceRecord',
          entityId: dto.sectionId,
          action: 'CREATE',
          actorCode: ActorCode.ACT_08, // Teacher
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
        _absentIds: absentEnrollmentIds,
      };
    });

    if (
      this.mailer &&
      txResult._absentIds.length > 0 &&
      typeof (this.prisma as any).studentEnrollment?.findMany === 'function'
    ) {
      const mailer = this.mailer;
      const absentIds = txResult._absentIds;
      const dateStr = txResult.date;
      const periodNo = txResult.periodNo;
      const sectionName = section.name;
      // Non-blocking background dispatch (outbox event already durably queued inside transaction).
      void (async () => {
        try {
          const enrollments = await this.prisma.studentEnrollment.findMany({
            where: { id: { in: absentIds } },
            include: {
              student: {
                include: {
                  person: { select: { firstName: true, lastName: true, primaryEmail: true } },
                  parentStudentLinks: {
                    where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
                    include: {
                      guardian: {
                        include: {
                          person: {
                            select: { primaryEmail: true, firstName: true, lastName: true, userAccount: { select: { email: true } } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          });
          const tasks: Array<() => Promise<unknown>> = [];
          for (const enr of enrollments) {
            const sName =
              `${enr.student?.person?.firstName ?? ''} ${enr.student?.person?.lastName ?? ''}`.trim() ||
              enr.student?.studentCode ||
              'Student';
            for (const l of enr.student?.parentStudentLinks || []) {
              const gPerson = l.guardian?.person;
              const gEmail = (gPerson?.primaryEmail || gPerson?.userAccount?.email || '').trim();
              if (!gEmail) continue;
              const gName =
                `${gPerson?.firstName ?? ''} ${gPerson?.lastName ?? ''}`.trim() || 'Parent / Guardian';
              tasks.push(() =>
                mailer.sendAttendanceAbsenceEmail({
                  toEmail: gEmail,
                  recipientName: gName,
                  studentName: sName,
                  studentCode: enr.student?.studentCode,
                  details: `Absent recorded on ${dateStr} during Period ${periodNo} in Section ${sectionName}.`,
                  dedupeKey: `att_abs_${dateStr}_p${periodNo}_${enr.studentId}_${gEmail.toLowerCase()}`,
                  dedupeWindowMs: 24 * 60 * 60 * 1000,
                }),
              );
            }
          }
          // Bounded concurrency prevents SMTP connection bursts on large roll calls.
          for (let i = 0; i < tasks.length; i += 3) {
            await Promise.allSettled(tasks.slice(i, i + 3).map((fn) => fn()));
          }
        } catch (err: any) {
          this.logger.warn(`Non-blocking attendance email failed: ${err?.message || err}`);
        }
      })();
    }

    const { _absentIds, ...res } = txResult;
    return res;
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
        attendanceCorrections: {
          orderBy: { createdAt: 'desc' },
        },
        absenceExplanations: {
          orderBy: { createdAt: 'desc' },
        },
      },
      take: 500,
    });
  }

  /**
   * Active teaching assignments for the authenticated teacher (BR-017).
   */
  async getMyAssignments(personId: string) {
    const assignments$ = eager(() =>
      this.prisma.teacherAssignment.findMany({
        where: { employee: { personId }, isActive: true },
        take: 200,
      }),
    );
    const streams$ = eager(() => this.prisma.stream.findMany());
    const employee = await this.prisma.employee.findUnique({
      where: { personId },
      select: { id: true, employeeCode: true },
    });
    if (!employee) return [];

    const assignments = await assignments$;
    if (assignments.length === 0) return [];

    const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];
    const [years, sections, subjects, streams, gradeRecords] = await Promise.all([
      this.prisma.academicYear.findMany({
        where: { id: { in: [...new Set(assignments.map((a) => a.academicYearId))] } },
      }),
      this.prisma.section.findMany({
        where: { id: { in: sectionIds } },
      }),
      this.prisma.subject.findMany({
        where: { id: { in: [...new Set(assignments.map((a) => a.subjectId))] } },
      }),
      streams$,
      this.prisma.grade.findMany({ where: { sections: { some: { id: { in: sectionIds } } } } }),
    ]);

    const yearMap = new Map(years.map((year) => [year.id, year.name]));
    const sectionMap = new Map(sections.map((section) => [section.id, section]));
    const subjectMap = new Map(subjects.map((subject) => [subject.id, subject.name]));
    const gradeMap = new Map(gradeRecords.map((grade) => [grade.id, grade.gradeNumber]));
    const streamMap = new Map(streams.map((stream) => [stream.id, stream.name]));

    return assignments.map((assignment) => {
      const section = sectionMap.get(assignment.sectionId);
      const gradeNumber = section ? gradeMap.get(section.gradeId) : undefined;
      const streamName = section?.streamId ? streamMap.get(section.streamId) : undefined;
      return {
        employeeId: employee.id,
        employeeCode: employee.employeeCode,
        academicYearId: assignment.academicYearId,
        academicYearName: yearMap.get(assignment.academicYearId) || assignment.academicYearId,
        sectionId: assignment.sectionId,
        sectionName: `${gradeNumber ? `Grade ${gradeNumber}-` : ''}${section?.name || assignment.sectionId}${streamName ? ` (${streamName})` : ''
          }`,
        subjectId: assignment.subjectId,
        subjectName: subjectMap.get(assignment.subjectId) || assignment.subjectId,
        assignmentRole: assignment.assignmentRole,
      };
    });
  }

  /**
   * Authoritative active roster for an assigned section. A teacher never receives
   * a roster for a section/subject they are not assigned to (BR-017).
   */
  async getAssignedSectionRoster(
    personId: string,
    academicYearId: string,
    sectionId: string,
    subjectId: string,
  ) {
    // Read alongside the authorization below and returned only when it passes.
    const enrollments$ = eager(() =>
      this.prisma.studentEnrollment.findMany({
        where: {
          academicYearId,
          sectionId,
          status: { in: ['Active', 'Repeating'] },
        },
        // Only what the roster shows; whole student and person records were 1 MB for a full class.
        select: { id: true, student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } } },
        take: 500,
      }),
    );
    const employee = await this.prisma.employee.findUnique({
      where: { personId },
      select: { id: true },
    });
    if (!employee) {
      throw Errors.forbidden('No active employee record is linked to this account.', 'TEACHER_EMPLOYEE_NOT_FOUND');
    }

    const isAuthorized = await this.teacherAssignment.isTeacherAssigned(
      employee.id,
      sectionId,
      subjectId,
      academicYearId,
    );
    if (!isAuthorized) {
      throw Errors.forbidden(
        'You are not assigned to this section and subject for the selected academic year (BR-017).',
        'UNASSIGNED_TEACHER_ROSTER',
      );
    }

    const enrollments = await enrollments$;

    return enrollments
      .map((enrollment) => {
        const person = enrollment.student.person;
        return {
          studentEnrollmentId: enrollment.id,
          studentCode: enrollment.student.studentCode,
          studentName: [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' '),
        };
      })
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));
  }
}
