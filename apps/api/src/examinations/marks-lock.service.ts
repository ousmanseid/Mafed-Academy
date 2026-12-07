import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { GradeScaleService } from './grade-scale.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export interface PublishExaminationResultsDto {
  examinationId: string;
  gradeId: string;
  sectionId?: string; // Optional: publish for a specific section or entire grade
}

/**
 * Enterprise Marks Publication & Snapshot Locking Service
 * Source Authority: MOD-08, BR-019, PR-05, IC-06, WF-07, EV-06, TC-036, TC-039, UAT-04
 *
 * Rules:
 * - BR-019: Registrar or Director is the official publisher of approved results
 * - TC-039: Missing GradeApproved submissions strictly blocks publication (APPROVALS_INCOMPLETE)
 * - PR-05 / IC-06: Snapshots grades into immutable published_result records protected against updates/deletes
 * - EV-06: Emits results.published event to notify students and verified parents
 */
@Injectable()
export class MarksLockService {
  private readonly logger = new Logger(MarksLockService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly gradeScale: GradeScaleService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  /**
   * Officially publish approved examination results (BR-019, IC-06, EV-06)
   */
  async publishExaminationResults(dto: PublishExaminationResultsDto, publisherUserId: string) {
    const exam = await this.prisma.examination.findUnique({
      where: { id: dto.examinationId },
    });

    if (!exam) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    if (exam.status === 'Closed') {
      throw Errors.conflict('Cannot publish results for a closed examination.');
    }

    // Build where clause for mark submissions
    const submissionWhere: any = {
      examinationId: dto.examinationId,
    };
    if (dto.sectionId) {
      submissionWhere.sectionId = dto.sectionId;
    }

    const submissions = await this.prisma.markSubmission.findMany({
      where: submissionWhere,
      include: {
        markSubmissionLines: true,
      },
    });

    if (submissions.length === 0) {
      throw Errors.validation('No mark submissions found for publication.');
    }

    const examDetails = await this.prisma.examination.findUnique({
      where: { id: dto.examinationId },
      select: { academicYearId: true, gradeId: true },
    });
    if (!examDetails) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    const curricula: Array<{ subjectId: string }> =
      typeof (this.prisma as any).curriculum?.findMany === 'function'
      ? ((await (this.prisma as any).curriculum.findMany({
          where: {
            academicYearId: examDetails.academicYearId,
            gradeId: dto.gradeId,
          },
          select: { subjectId: true },
        })) as Array<{ subjectId: string }>)
      : [];
    const requiredSubjectIds = new Set(curricula.map((curriculum) => curriculum.subjectId));
    const submittedSubjectIds = new Set(submissions.map((submission) => submission.subjectId));
    const missingSubjectIds = [...requiredSubjectIds].filter(
      (subjectId) => !submittedSubjectIds.has(subjectId),
    );
    if (missingSubjectIds.length > 0) {
      throw Errors.validation(
        `APPROVALS_INCOMPLETE: ${missingSubjectIds.length} configured subject result(s) are missing.`,
      );
    }

    // TC-039: Check for incomplete approvals
    const incompleteSubmissions = submissions.filter((s) => s.status !== 'GradeApproved');
    if (incompleteSubmissions.length > 0) {
      throw Errors.conflict(
        `APPROVALS_INCOMPLETE: ${incompleteSubmissions.length} mark submission(s) have not passed GradeApproved review.`,
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Determine next version number for this examination & grade/section
      const previousPublication = await tx.resultPublication.findFirst({
        where: {
          examinationId: dto.examinationId,
          gradeId: dto.gradeId,
          sectionId: dto.sectionId || null,
        },
        orderBy: { versionNo: 'desc' },
      });

      const nextVersionNo = previousPublication ? previousPublication.versionNo + 1 : 1;

      // Mark previous publications as not current (PR-05)
      if (previousPublication) {
        await tx.resultPublication.updateMany({
          where: {
            examinationId: dto.examinationId,
            gradeId: dto.gradeId,
            sectionId: dto.sectionId || null,
          },
          data: { isCurrent: false },
        });
      }

      // 2. Create new ResultPublication header
      const publication = await tx.resultPublication.create({
        data: {
          examinationId: dto.examinationId,
          gradeId: dto.gradeId,
          sectionId: dto.sectionId || null,
          versionNo: nextVersionNo,
          isCurrent: true,
          publishedByUserId: publisherUserId,
        },
      });

      // 3. Snapshot lines into immutable published_result table (IC-06)
      const rowsToCreate: Array<{
        resultPublicationId: string;
        studentEnrollmentId: string;
        subjectId: string;
        finalScore: Prisma.Decimal;
        letterGrade: null;
        componentSnapshotJson: any;
      }> = [];
      for (const submission of submissions) {
        for (const line of submission.markSubmissionLines) {
          const finalScore = Number(line.totalWeightedScore);
          this.gradeScale.evaluateScore(finalScore);
          rowsToCreate.push({
            resultPublicationId: publication.id,
            studentEnrollmentId: line.studentEnrollmentId,
            subjectId: submission.subjectId,
            finalScore: new Prisma.Decimal(finalScore),
            letterGrade: null,
            componentSnapshotJson: line.componentBreakdown as any,
          });
        }
      }

      if (rowsToCreate.length > 0) {
        if (typeof (tx.publishedResult as any).createMany === 'function') {
          await (tx.publishedResult as any).createMany({ data: rowsToCreate });
        } else {
          await Promise.all(rowsToCreate.map((data) => tx.publishedResult.create({ data })));
        }
      }

      const submissionIds = submissions.map((s) => s.id);
      if (submissionIds.length > 0) {
        if (typeof (tx.markSubmission as any).updateMany === 'function') {
          await (tx.markSubmission as any).updateMany({
            where: { id: { in: submissionIds } },
            data: { status: 'Published' },
          });
        } else {
          await Promise.all(
            submissionIds.map((id) =>
              tx.markSubmission.update({
                where: { id },
                data: { status: 'Published' },
              }),
            ),
          );
        }
      }
      const publishedResults = rowsToCreate;

      // 4. Emit EV-06: results.published event
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_06_RESULTS_PUBLISHED,
          aggregateType: 'result_publication',
          aggregateId: publication.id,
          payload: {
            resultPublicationId: publication.id,
            examinationId: dto.examinationId,
            gradeId: dto.gradeId,
            sectionId: dto.sectionId || null,
            versionNo: nextVersionNo,
            publishedResultCount: publishedResults.length,
            publishedByUserId: publisherUserId,
          },
        },
        tx,
      );

      // 5. Audit log (SC-21)
      await this.audit.log(
        {
          actorUserId: publisherUserId,
          action: 'EXAMINATION_RESULTS_PUBLISHED',
          entityType: 'ResultPublication',
          entityId: publication.id,
          details: {
            examinationId: dto.examinationId,
            gradeId: dto.gradeId,
            versionNo: nextVersionNo,
            totalPublishedRows: publishedResults.length,
          },
        },
        tx,
      );

      this.logger.log(
        `Results officially published: publication ${publication.id} v${nextVersionNo} (${publishedResults.length} marks)`,
      );

      return {
        publication,
        publishedCount: publishedResults.length,
        enrollmentIds: Array.from(new Set(publishedResults.map((r) => r.studentEnrollmentId))),
      };
    });

    if (
      this.mailer &&
      result.enrollmentIds.length > 0 &&
      typeof (this.prisma as any).studentEnrollment?.findMany === 'function'
    ) {
      try {
        const gradeObj =
          typeof (this.prisma as any).grade?.findUnique === 'function'
            ? await this.prisma.grade.findUnique({ where: { id: dto.gradeId }, select: { name: true } })
            : null;
        const enrollments = await this.prisma.studentEnrollment.findMany({
          where: { id: { in: result.enrollmentIds } },
          include: {
            student: {
              include: {
                person: { select: { firstName: true, lastName: true, primaryEmail: true } },
                parentStudentLinks: {
                  where: { verificationStatus: 'Verified', notificationAccess: true },
                  include: { guardian: { include: { person: { select: { primaryEmail: true } } } } },
                },
              },
            },
          },
        });
        const emailJobs: Promise<unknown>[] = [];
        for (const enr of enrollments) {
          const sName =
            `${enr.student?.person?.firstName ?? ''} ${enr.student?.person?.lastName ?? ''}`.trim() ||
            enr.student?.studentCode ||
            'Student';
          const emails = new Set<string>();
          if (enr.student?.person?.primaryEmail) emails.add(enr.student.person.primaryEmail.trim());
          for (const l of enr.student?.parentStudentLinks || []) {
            if (l.guardian?.person?.primaryEmail) emails.add(l.guardian.person.primaryEmail.trim());
          }
          for (const toEmail of emails) {
            emailJobs.push(
              this.mailer!.sendExamResultsPublishedEmail({
                toEmail,
                recipientName: sName,
                studentName: sName,
                examTitle: exam.name,
                gradeName: gradeObj?.name,
              }),
            );
          }
        }
        await Promise.allSettled(emailJobs);
      } catch (err: any) {
        this.logger.warn(`Non-blocking exam result email failed: ${err?.message || err}`);
      }
    }

    return {
      publication: result.publication,
      publishedCount: result.publishedCount,
    };
  }

  /**
   * Retrieve published results for a student enrollment (visible to student & verified parents)
   */
  async getStudentPublishedResults(studentEnrollmentId: string, examinationId?: string) {
    const whereClause: any = {
      studentEnrollmentId,
      resultPublication: {
        isCurrent: true,
      },
    };

    if (examinationId) {
      whereClause.resultPublication.examinationId = examinationId;
    }

    return await this.prisma.publishedResult.findMany({
      where: whereClause,
      include: {
        resultPublication: {
          include: {
            examination: true,
          },
        },
      },
      orderBy: { publishedAt: 'desc' },
    });
  }
}
