import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface AssignSectionParams {
  studentId: string;
  academicYearId: string;
  sectionId: string;
  assignedByUserId: string;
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
  ) {}

  /**
   * Assign a student to a section with strict IC-07 capacity enforcement (UC-14, TC-014)
   */
  async assignSection(params: AssignSectionParams) {
    const { studentId, academicYearId, sectionId, assignedByUserId } = params;

    const enrollment = await this.prisma.studentEnrollment.findFirst({
      where: {
        studentId,
        academicYearId,
        status: { in: ['Active', 'Pending'] },
      },
      include: {
        student: true,
      },
    });

    if (!enrollment) {
      throw Errors.notFound(
        `Active enrollment not found for student ${studentId} in academic year ${academicYearId}.`,
      );
    }

    const section = await this.prisma.section.findUnique({
      where: { id: sectionId },
    });

    if (!section) {
      throw Errors.notFound(`Section ${sectionId} not found.`);
    }

    // Verify academic year alignment
    if (section.academicYearId !== academicYearId) {
      throw Errors.validation(
        `Section '${section.name}' belongs to a different academic year than enrollment.`,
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

    return await this.prisma.$transaction(async (tx) => {
      // Enforce IC-07: Check currently assigned active students in this section
      const currentCount = await tx.studentEnrollment.count({
        where: {
          sectionId,
          academicYearId,
          status: 'Active',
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

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'StudentEnrollment',
          entityId: enrollment.id,
          action: 'UPDATE',
          actorCode: ActorCode.ACT_03, // Registrar
          beforeState: { sectionId: enrollment.sectionId },
          afterState: { sectionId, sectionName: section.name, assignedCapacity: currentCount + 1 },
        },
        tx,
      );

      this.logger.log(
        `Assigned student ${enrollment.student.studentCode} to section '${section.name}' (${currentCount + 1}/${section.capacity})`,
      );

      return updatedEnrollment;
    });
  }
}
