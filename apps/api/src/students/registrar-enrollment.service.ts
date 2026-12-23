import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { planCurriculumCourses, registerEnrollmentCourses } from '../academics/course-enrollment.js';
import { assertAdmissionFeesCleared, billEnrollmentFeesTx, linkAdmissionInvoicesTx } from '../finance/enrollment-billing.js';
import { ActorCode, Errors, OutboxEventType, type StudentOfficiallyEnrolledPayload, ENROLLMENT_GRADE_POLICY_MESSAGE, isEnrollmentGradeNumber } from '@mafed/shared';

export interface ConfirmEnrollmentParams {
  applicationId: string;
  academicYearId: string;
  gradeId: string;
  streamId?: string;
  sectionId?: string;
  enrolledByUserId: string;
}

/**
 * Enterprise Registrar Official Enrollment Service
 * Source Authority: UC-13, BR-002, BR-005, WF-03, IC-01, TC-011
 *
 * Rules:
 * - Application must be in 'OfferAccepted' status (BR-002, WF-03)
 * - Finance gates 1 and 2 (C-21): application fee verified and registration fees paid or waived; the
 *   admission invoices are linked to the new enrollment and the year fees billed from the approved tariff
 * - Assigns permanent non-reusable student ID format: MAFED/YYYY/SEQ (IC-01)
 * - Atomic creation of Student, StudentEnrollment, and state transition to 'Enrolled'
 * - Emits EV-03 (student.officially_enrolled)
 * - Audit logs full enrollment event (SC-21)
 */
@Injectable()
export class RegistrarEnrollmentService {
  private readonly logger = new Logger(RegistrarEnrollmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * Confirm official enrollment of an accepted applicant (UC-13, TC-011)
   */
  async confirmEnrollment(params: ConfirmEnrollmentParams) {
    const { applicationId, academicYearId, gradeId, streamId, sectionId, enrolledByUserId } =
      params;

    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      // Application has no applicantPerson relation (only applicantPersonId): including it failed every call.
      include: {
        offers: {
          where: { status: 'OfferAccepted' },
          include: { seatReservation: true },
        },
      },
    });

    if (!application) {
      throw Errors.notFound(`Admission application ${applicationId} not found.`);
    }

    // Rule BR-002 & WF-03: Application must be OfferAccepted
    if (application.status !== 'OfferAccepted') {
      throw Errors.illegalState(
        `Application cannot be enrolled: status is '${application.status}' (must be 'OfferAccepted' per WF-03).`,
        'INVALID_ENROLLMENT_STATE',
      );
    }

    // Read together with the fee check below; judged in order after it.
    const currentYear = new Date().getFullYear();
    const reads = Promise.all([
      this.prisma.student.findUnique({
        where: { personId: application.applicantPersonId },
      }),
      this.prisma.student.count({
        where: {
          studentCode: {
            startsWith: `MAFED/${currentYear}/`,
          },
        },
      }),
      this.prisma.grade.findUnique({ where: { id: gradeId } }),
    ]);
    reads.catch(() => undefined);

    // Finance gates 1 and 2 (C-21), the same rule as the Registrar desk: no student without paid admission fees.
    await assertAdmissionFeesCleared(this.prisma, application);

    // Check if student already enrolled for this person (IC-01)
    const [existingStudent, countStudentsThisYear, grade] = await reads;

    if (existingStudent) {
      throw Errors.conflict(
        `Person ${application.applicantPersonId} is already officially enrolled as student ${existingStudent.studentCode} (IC-01).`,
        'STUDENT_ALREADY_ENROLLED',
      );
    }

    // Generate atomic permanent student code: MAFED/YYYY/SEQ (IC-01)
    const seq = String(countStudentsThisYear + 1).padStart(4, '0');
    const studentCode = `MAFED/${currentYear}/${seq}`;

    if (!grade) {
      throw Errors.notFound(`Grade ${gradeId} not found.`);
    }
    if (!isEnrollmentGradeNumber(grade.gradeNumber)) {
      throw Errors.validation(`${grade.name} is not an enrollment grade. ${ENROLLMENT_GRADE_POLICY_MESSAGE}`);
    }
    const plannedCourses = await planCurriculumCourses(this.prisma, {
      academicYearId,
      gradeId,
      gradeName: grade.name,
      requiresStream: grade.requiresStream,
      streamId: grade.requiresStream ? streamId || null : null,
      sectionId: sectionId || null,
    });

    const created = await this.prisma.$transaction(async (tx) => {
      // 1. Create Student Master Record (IC-01)
      const student = await tx.student.create({
        data: {
          personId: application.applicantPersonId,
          studentCode,
          enrolledByUserId,
          currentLifecycleStatus: 'Active',
        },
      });

      // 2. Create StudentEnrollment
      const enrollment = await tx.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicYearId,
          gradeId,
          streamId,
          sectionId,
          pathway: application.pathway || 'New',
          status: 'Active',
        },
      });

      // 2b. Curriculum course enrollment (same transaction: no enrollment without courses)
      await registerEnrollmentCourses(tx, {
        studentId: student.id,
        studentEnrollmentId: enrollment.id,
        academicYearId,
        gradeId,
        sectionId: sectionId || null,
        registeredByUserId: enrolledByUserId,
        courses: plannedCourses,
      });

      // 2c. The admission invoices and payments now belong to the student (never billed again).
      await linkAdmissionInvoicesTx(tx, applicationId, enrollment.id, student.id);

      // 3. Update Application status to Enrolled
      await tx.application.update({
        where: { id: applicationId },
        data: { status: 'Enrolled' },
      });

      // 4. Update Seat Reservation to Fulfilled and transfer seat from reserved to enrolled (IC-10)
      const acceptedOffer = application.offers[0];
      if (acceptedOffer?.seatReservationId && acceptedOffer.seatReservation) {
        await tx.seatReservation.update({
          where: { id: acceptedOffer.seatReservationId },
          data: { status: 'Fulfilled' },
        });

        // Convert reserved seat into enrolled seat
        await tx.seatCapacity.update({
          where: { id: acceptedOffer.seatReservation.seatCapacityId },
          data: {
            reservedSeats: { decrement: 1 },
            enrolledSeats: { increment: 1 },
          },
        });
      }

      // 5. Emit EV-03: student.officially_enrolled (DBR-04)
      const payload: StudentOfficiallyEnrolledPayload = {
        aggregateId: student.id,
        occurredAt: new Date().toISOString(),
        actorUserId: enrolledByUserId,
        studentId: student.id,
        studentCode,
        personId: application.applicantPersonId,
        academicYearId,
        gradeId,
        streamId,
        sectionId,
        enrolledByUserId,
      };

      await this.outbox.emit(
        OutboxEventType.EV_03_STUDENT_OFFICIALLY_ENROLLED,
        payload,
        tx,
      );

      // 6. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          action: 'CREATE',
          actorCode: ActorCode.ACT_03, // Registrar
          afterState: {
            studentCode,
            status: 'Active',
            enrollmentId: enrollment.id,
            applicationId,
          },
        },
        tx,
      );

      this.logger.log(`Student officially enrolled: ${studentCode} (${student.id})`);
      return { student, enrollment };
    });

    // Year fees from the approved tariff (tuition and other non-admission fees). Separate transaction: a
    // billing problem never undoes the registration; Finance can bill from the billing desk.
    let yearBilling: Awaited<ReturnType<typeof billEnrollmentFeesTx>> | { error: string } | null = null;
    try {
      yearBilling = await this.prisma.$transaction((tx) => billEnrollmentFeesTx(tx, created.enrollment.id));
    } catch (e) {
      this.logger.warn(`Year billing for ${created.student.studentCode} deferred: ${(e as Error).message}`);
      yearBilling = { error: 'Year fees were not billed automatically; bill them from the Finance billing desk.' };
    }
    return { ...created, yearBilling };
  }
}
