import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { planCurriculumCourses, registerEnrollmentCourses } from '../academics/course-enrollment.js';
import { assertReturningCleared, linkReturningInvoicesTx } from '../finance/enrollment-billing.js';
import { ActorCode, Errors, ENROLLMENT_GRADE_POLICY_MESSAGE, isEnrollmentGradeNumber } from '@mafed/shared';

export interface ReEnrollStudentParams {
  studentId: string;
  targetAcademicYearId: string;
  targetGradeId: string;
  targetStreamId?: string;
  enrolledByUserId: string;
}

/**
 * Enterprise Returning Student Re-Enrollment & Roll-Forward Service
 * Source Authority: WF-03, BR-003, TC-012
 *
 * Rules:
 * - Student must exist and be in 'Active' or 'Probation' status (BR-003).
 * - Students with status 'Withdrawn', 'Suspended', or 'Graduated' cannot re-enroll without formal reinstatement.
 * - Prevents duplicate active enrollment in the same academic year.
 * - Records new enrollment with pathway 'Returning'.
 * - Full audit trail recorded (SC-21).
 */
@Injectable()
export class ReturningStudentService {
  private readonly logger = new Logger(ReturningStudentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Re-enroll returning student for a new academic year (WF-03, BR-003, TC-012)
   */
  async reEnrollStudent(params: ReEnrollStudentParams) {
    const { studentId, targetAcademicYearId, targetGradeId, targetStreamId, enrolledByUserId } =
      params;

    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: {
        enrollments: {
          orderBy: { enrolledAt: 'desc' },
        },
      },
    });

    if (!student) {
      throw Errors.notFound(`Student with ID ${studentId} not found.`);
    }

    // Rule BR-003: Only Active or Probation students may re-enroll directly
    const allowedStatuses = ['Active', 'Probation'];
    if (!allowedStatuses.includes(student.currentLifecycleStatus)) {
      throw Errors.illegalState(
        `Student cannot re-enroll in status '${student.currentLifecycleStatus}' (BR-003 requires Active or Probation). Formal reinstatement is required.`,
        'STUDENT_INELIGIBLE_FOR_REENROLLMENT',
      );
    }

    // Check duplicate enrollment in target academic year
    const existingEnrollment = student.enrollments.find(
      (e) => e.academicYearId === targetAcademicYearId,
    );
    if (existingEnrollment) {
      throw Errors.conflict(
        `Student is already enrolled in academic year ${targetAcademicYearId}.`,
        'DUPLICATE_ACADEMIC_YEAR_ENROLLMENT',
      );
    }

    // WF-03: Finance clears the returning student (re-enrollment invoice from the approved tariff) first.
    const [retCase, targetGrade] = await Promise.all([
      assertReturningCleared(this.prisma, student.id, targetAcademicYearId),
      this.prisma.grade.findUnique({ where: { id: targetGradeId } }),
    ]);
    if (!targetGrade) {
      throw Errors.notFound(`Grade ${targetGradeId} not found.`);
    }
    if (!isEnrollmentGradeNumber(targetGrade.gradeNumber)) {
      throw Errors.validation(`${targetGrade.name} is not an enrollment grade. ${ENROLLMENT_GRADE_POLICY_MESSAGE}`);
    }
    const plannedCourses = await planCurriculumCourses(this.prisma, {
      academicYearId: targetAcademicYearId,
      gradeId: targetGradeId,
      gradeName: targetGrade.name,
      requiresStream: targetGrade.requiresStream,
      streamId: targetGrade.requiresStream ? targetStreamId || null : null,
    });

    return await this.prisma.$transaction(async (tx) => {
      // 1. Mark previous active enrollment as Completed if applicable
      const latestEnrollment = student.enrollments[0];
      if (latestEnrollment && latestEnrollment.status === 'Active') {
        await tx.studentEnrollment.update({
          where: { id: latestEnrollment.id },
          data: { status: 'Completed' },
        });
      }

      // 2. Create new enrollment for target academic year
      const newEnrollment = await tx.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicYearId: targetAcademicYearId,
          gradeId: targetGradeId,
          streamId: targetStreamId,
          pathway: 'Returning',
          status: 'Active',
        },
      });

      // 2a. The re-enrollment invoice belongs to the new enrollment; the case is complete.
      await linkReturningInvoicesTx(tx, retCase.id, newEnrollment.id);
      await tx.returningCase.update({ where: { id: retCase.id }, data: { registrarStatus: 'Confirmed', status: 'Enrolled' } });

      // 2b. Curriculum course enrollment for the new academic year (history untouched)
      await registerEnrollmentCourses(tx, {
        studentId: student.id,
        studentEnrollmentId: newEnrollment.id,
        academicYearId: targetAcademicYearId,
        gradeId: targetGradeId,
        sectionId: null,
        registeredByUserId: enrolledByUserId,
        courses: plannedCourses,
      });

      // 3. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'StudentEnrollment',
          entityId: newEnrollment.id,
          action: 'CREATE',
          actorCode: ActorCode.ACT_03, // Registrar
          afterState: {
            studentId,
            studentCode: student.studentCode,
            academicYearId: targetAcademicYearId,
            gradeId: targetGradeId,
            streamId: targetStreamId,
            pathway: 'Returning',
          },
        },
        tx,
      );

      this.logger.log(
        `Returning student ${student.studentCode} re-enrolled for year ${targetAcademicYearId}`,
      );

      return newEnrollment;
    });
  }
}
