import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

/**
 * Enterprise Student Permanent Record Preservation & Archive Service
 * Source Authority: IC-01, BR-029
 *
 * Rules:
 * - IC-01: Permanent Student Record Preservation — hard DELETE of student or historical
 *   academic records is strictly prohibited at application and database level.
 * - BR-029: Immutable Academic History — archived records remain permanently accessible
 *   for transcript generation, institutional audits, and historical verification.
 * - Provides historical student portfolio export and soft-archive preservation locking.
 * - Full audit trail recorded (SC-21).
 */
@Injectable()
export class StudentArchiveService {
  private readonly logger = new Logger(StudentArchiveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Block hard deletion of student record (IC-01, BR-029)
   */
  async deleteStudent(studentId: string): Promise<never> {
    throw Errors.illegalState(
      `Hard deletion of student record ${studentId} is strictly prohibited (IC-01 & BR-029: Permanent Record Preservation). Use lifecycle status 'Withdrawn' or archive instead.`,
      'ILLEGAL_RECORD_DELETION',
    );
  }

  /**
   * Block hard deletion of student enrollment record (IC-01, BR-029)
   */
  async deleteEnrollment(enrollmentId: string): Promise<never> {
    throw Errors.illegalState(
      `Hard deletion of enrollment record ${enrollmentId} is strictly prohibited (IC-01 & BR-029: Immutable Academic History).`,
      'ILLEGAL_RECORD_DELETION',
    );
  }

  /**
   * Export complete immutable student academic portfolio (IC-01, BR-029)
   */
  async getStudentHistoricalPortfolio(studentId: string, requestedByUserId: string) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: {
        person: true,
        enrollments: {
          include: {
            academicYear: true,
            grade: true,
            stream: true,
            section: true,
            studentMarks: {
              include: {
                assessmentComponent: true,
              },
            },
          },
          orderBy: { enrolledAt: 'asc' },
        },
        parentStudentLinks: {
          include: {
            guardian: {
              include: {
                person: true,
              },
            },
          },
        },
        disciplinaryCases: true,
      },
    });

    if (!student) {
      throw Errors.notFound(`Student with ID ${studentId} not found.`);
    }

    // Write audit log for sensitive historical portfolio inspection (SC-21)
    await this.audit.log({
      entityType: 'Student',
      entityId: studentId,
      action: 'VIEW',
      actorCode: ActorCode.ACT_03, // Registrar
      afterState: {
        studentCode: student.studentCode,
        requestedByUserId,
        exportedAt: new Date().toISOString(),
      },
    });

    this.logger.log(`Exported historical academic portfolio for ${student.studentCode}`);
    return student;
  }
}
