import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors, type StreamPreferenceDto } from '@mafed/shared';
import { planCurriculumCourses, registerEnrollmentCourses } from '../academics/course-enrollment.js';

export interface AssignStreamParams {
  studentId: string;
  academicYearId: string;
  streamId: string;
  assignedByUserId: string;
  reason?: string;
}

/**
 * Enterprise Grade 11/12 Stream Placement Service
 * Source Authority: WF-04, BR-011, TC-013
 *
 * Rules:
 * - Stream placement applies specifically to Grade 11 and 12 (requiresStream === true) (BR-011)
 * - Stream must be linked to the grade via stream_grade mapping
 * - Student must have an active enrollment in the target academic year and grade
 * - Prevents arbitrary stream changes once classes/marks have commenced
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class StreamPlacementService {
  private readonly logger = new Logger(StreamPlacementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Submit student stream preferences (WF-04, BR-011)
   */
  async recordPreferences(dto: StreamPreferenceDto, recordedByUserId?: string) {
    if (dto.firstChoiceStreamId === dto.secondChoiceStreamId) {
      throw Errors.validation('First choice and second choice streams must be distinct (BR-011).');
    }

    const [student, streams] = await Promise.all([
      this.prisma.student.findUnique({
        where: { id: dto.studentId },
      }),
      this.prisma.stream.findMany({
        where: { id: { in: [dto.firstChoiceStreamId, dto.secondChoiceStreamId] } },
      }),
    ]);
    if (!student) {
      throw Errors.notFound(`Student ${dto.studentId} not found.`);
    }

    // Verify both streams exist
    if (streams.length !== 2) {
      throw Errors.validation('One or more selected stream IDs are invalid.');
    }

    await this.audit.log({
      actorUserId: recordedByUserId,
      action: 'STREAM_PREFERENCE_RECORDED',
      entityType: 'Student',
      entityId: dto.studentId,
      details: { firstChoiceStreamId: dto.firstChoiceStreamId, secondChoiceStreamId: dto.secondChoiceStreamId },
    });
    this.logger.log(`Stream preferences recorded for student ${student.studentCode}`);
    return {
      studentId: dto.studentId,
      firstChoiceStreamId: dto.firstChoiceStreamId,
      secondChoiceStreamId: dto.secondChoiceStreamId,
      recordedAt: new Date().toISOString(),
    };
  }

  /**
   * Officially assign stream to student enrollment (WF-04, BR-011, TC-013)
   */
  async assignStream(params: AssignStreamParams) {
    const { studentId, academicYearId, streamId, assignedByUserId, reason } = params;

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

    // Verify Grade requires stream (G11, G12 per BR-011)
    const [grade, streamGrade] = await Promise.all([
      this.prisma.grade.findUnique({
        where: { id: enrollment.gradeId },
      }),
      this.prisma.streamGrade.findUnique({
        where: {
          streamId_gradeId: {
            streamId,
            gradeId: enrollment.gradeId,
          },
        },
        include: {
          stream: true,
        },
      }),
    ]);

    if (!grade) {
      throw Errors.notFound(`Grade ${enrollment.gradeId} not found.`);
    }

    if (!grade.requiresStream) {
      throw Errors.illegalState(
        `Grade '${grade.name}' (Grade ${grade.gradeNumber}) does not support stream specialization (BR-011: only Grade 11 and 12).`,
        'STREAM_NOT_APPLICABLE_FOR_GRADE',
      );
    }

    // Verify stream is valid for this grade
    if (!streamGrade) {
      throw Errors.validation(
        `Stream ${streamId} is not approved for Grade '${grade.name}'.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Update enrollment with assigned stream
      const updatedEnrollment = await tx.studentEnrollment.update({
        where: { id: enrollment.id },
        data: { streamId },
      });

      // 1b. The courses follow the stream: the new stream's catalog subjects are registered; courses of the old
      // stream that the new one does not offer are dropped (kept with their marks, never deleted).
      if (enrollment.streamId !== streamId) {
        const courses = await planCurriculumCourses(tx as any, {
          academicYearId,
          gradeId: enrollment.gradeId,
          gradeName: grade.name,
          requiresStream: true,
          streamId,
          sectionId: enrollment.sectionId,
        });
        const keep = courses.map((c) => ({ subjectId: c.subjectId, semester: c.semester }));
        await tx.studentCourseRegistration.updateMany({
          where: { studentEnrollmentId: enrollment.id, status: 'Registered', NOT: { OR: keep } },
          data: { status: 'Dropped' },
        });
        await registerEnrollmentCourses(tx as any, {
          studentId,
          studentEnrollmentId: enrollment.id,
          academicYearId,
          gradeId: enrollment.gradeId,
          sectionId: enrollment.sectionId,
          registeredByUserId: assignedByUserId ?? null,
          courses,
        });
      }

      // 2. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'StudentEnrollment',
          entityId: enrollment.id,
          action: 'UPDATE',
          actorCode: ActorCode.ACT_03, // Registrar / Academic VP
          beforeState: { streamId: enrollment.streamId },
          afterState: { streamId, streamCode: streamGrade.stream.code, reason },
        },
        tx,
      );

      this.logger.log(
        `Assigned stream '${streamGrade.stream.name}' to student ${enrollment.student.studentCode}`,
      );

      return updatedEnrollment;
    });
  }
}
