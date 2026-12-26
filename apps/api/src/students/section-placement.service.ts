import { emitStudentNewsTx } from '../events/student-news-event.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { syncMissingCurriculumForEnrollment } from '../academics/course-enrollment.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface AssignSectionParams {
  studentId: string;
  /** Optional: derived from the section when omitted. */
  academicYearId?: string;
  sectionId: string;
  assignedByUserId: string;
  actorCode?: string;
}

/**
 * Enterprise Section & Classroom Placement Service
 * Source Authority: UC-14, IC-07, IC-10, TC-014
 *
 * Rules:
 * - Student must be actively enrolled in the same academic year and grade as the section
 * - If section is stream-specific, student's stream must match the section's stream
 * - Enforces IC-07: Section capacity ceiling (cannot exceed section.capacity)
 * - Row-safe transactional capacity check to prevent race-condition overfilling (TC-014)
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class SectionPlacementService {
  private readonly logger = new Logger(SectionPlacementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  /**
   * Assign a student to a section with strict IC-07 capacity enforcement (UC-14, TC-014)
   */
  async assignSection(params: AssignSectionParams) {
    const { studentId, sectionId, assignedByUserId } = params;
    if (!studentId || !sectionId) {
      throw Errors.validation('studentId and sectionId are required.');
    }

    const readEnrollment = (yearId: string) =>
      this.prisma.studentEnrollment.findFirst({
        where: {
          studentId,
          academicYearId: yearId,
          status: { in: ['Active', 'Repeating', 'Pending'] },
        },
        include: {
          student: true,
        },
      });
    // With the year given, the enrollment is read together with the section.
    const [section, enrollmentOfYear] = await Promise.all([
      this.prisma.section.findUnique({
        where: { id: sectionId },
      }),
      params.academicYearId ? readEnrollment(params.academicYearId) : null,
    ]);
    if (!section) {
      throw Errors.notFound(`Section ${sectionId} not found.`);
    }
    // The section fixes the academic year; a caller-supplied year must agree with it.
    const academicYearId = params.academicYearId || section.academicYearId;
    if (section.academicYearId !== academicYearId) {
      throw Errors.validation(
        `Section '${section.name}' belongs to a different academic year than enrollment.`,
      );
    }

    const enrollment = params.academicYearId ? enrollmentOfYear : await readEnrollment(academicYearId);

    if (!enrollment) {
      throw Errors.notFound(
        `Active enrollment not found for student ${studentId} in academic year ${academicYearId}.`,
      );
    }

    // Verify grade alignment
    if (section.gradeId !== enrollment.gradeId) {
      throw Errors.validation(
        `Section '${section.name}' belongs to a different grade than student's enrolled grade.`,
      );
    }

    // Verify stream alignment if section is stream-specific
    if (section.streamId && section.streamId !== enrollment.streamId) {
      throw Errors.validation(
        `Section '${section.name}' is designated for a different academic stream.`,
      );
    }

    if (enrollment.sectionId === sectionId) {
      return enrollment;
    }

    return await this.prisma.$transaction(async (tx) => {
      // Serialize placements into this section so two concurrent moves cannot overfill it (TC-014).
      await tx.$queryRaw`SELECT id FROM "section" WHERE id = ${sectionId}::uuid FOR UPDATE`;

      // Enforce IC-07: Check currently assigned students in this section
      const currentCount = await tx.studentEnrollment.count({
        where: {
          sectionId,
          academicYearId,
          status: { in: ['Active', 'Repeating'] },
        },
      });

      if (currentCount >= section.capacity) {
        throw Errors.conflict(
          `Section '${section.name}' has reached its maximum capacity of ${section.capacity} students (IC-07).`,
          'SECTION_CAPACITY_EXCEEDED',
        );
      }

      // Update student enrollment with section assignment
      const updatedEnrollment = await tx.studentEnrollment.update({
        where: { id: enrollment.id },
        data: { sectionId },
      });

      // Registered courses follow the student to the new section (teacher, marks and approvals are
      // per section), so the course table stays connected to the right class.
      const movedCourses = await tx.studentCourseRegistration.updateMany({
        where: { studentEnrollmentId: enrollment.id, status: 'Registered' },
        data: { sectionId },
      });

      const syncedMissingCourses = ['Active', 'Repeating'].includes(updatedEnrollment.status)
        ? await syncMissingCurriculumForEnrollment(
            tx,
            {
              id: updatedEnrollment.id,
              studentId: updatedEnrollment.studentId,
              academicYearId: updatedEnrollment.academicYearId,
              gradeId: updatedEnrollment.gradeId,
              streamId: updatedEnrollment.streamId,
              sectionId,
            },
            assignedByUserId,
          )
        : 0;

      await emitStudentNewsTx(tx, [{ news: 'SectionAssigned', studentEnrollmentId: enrollment.id, sectionId, sectionName: section.name }]);

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'StudentEnrollment',
          entityId: enrollment.id,
          action: 'UPDATE',
          actorCode: params.actorCode || ActorCode.ACT_04,
          actorUserId: assignedByUserId,
          beforeState: { sectionId: enrollment.sectionId },
          afterState: {
            sectionId,
            sectionName: section.name,
            assignedCapacity: currentCount + 1,
            courseRegistrationsMoved: movedCourses.count,
            syncedMissingCourses,
          },
        },
        tx,
      );

      this.logger.log(
        `Assigned student ${enrollment.student.studentCode} to section '${section.name}' (${currentCount + 1}/${section.capacity})`,
      );

      return updatedEnrollment;
    }).then((updatedEnrollment) => {
      bumpSyncEpoch('students');
      bumpSyncEpoch('academics');
      bumpSyncEpoch('registrar');
      this.realtime?.publish({ domain: 'students', action: 'SECTION_ASSIGNED', targetStudentId: studentId });
      this.realtime?.publish({ domain: 'academics', action: 'SECTION_ASSIGNED' });
      this.realtime?.publish({ domain: 'registrar', action: 'SECTION_ASSIGNED' });
      return updatedEnrollment;
    });
  }
}
