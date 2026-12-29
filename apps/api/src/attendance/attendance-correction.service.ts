import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';

export interface CorrectAttendanceDto {
  attendanceRecordId: string;
  correctedStatus: 'Present' | 'AbsentUnexcused' | 'AbsentExcused' | 'Late' | 'PartialDay' | 'PendingReview';
  reason: string; // Mandatory audit reason (TC-030)
}

export interface SubmitAbsenceExplanationDto {
  attendanceRecordId: string;
  explanationText: string;
  evidenceFileId?: string;
}

export interface ReviewAbsenceExplanationDto {
  explanationId: string;
  status: 'Approved' | 'Rejected';
  reviewReason?: string;
}

/**
 * Enterprise Attendance Correction and Absence Explanation Service
 * Source Authority: MOD-07, BR-008, FR-011, TC-030, IC-14
 *
 * Rules:
 * - Attendance records cannot be deleted (IC-14, SC-29)
 * - Any status adjustment requires an append-only attendance_correction row (P-10)
 * - Reason is strictly mandatory; empty or whitespace-only reasons are rejected (TC-030)
 * - Reviewing an absence explanation updates the record status and creates a correction row
 */
@Injectable()
export class AttendanceCorrectionService {
  private readonly logger = new Logger(AttendanceCorrectionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Correct an attendance record status with mandatory institutional audit reason (TC-030)
   */
  async correctAttendanceStatus(dto: CorrectAttendanceDto, approvedByUserId: string) {
    if (!dto.reason || dto.reason.trim().length < 5) {
      throw Errors.validation(
        'Mandatory institutional reason must be provided for attendance correction (min 5 characters).',
      );
    }

    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: dto.attendanceRecordId },
    });

    if (!record) {
      throw Errors.notFound(`Attendance record ${dto.attendanceRecordId} not found.`);
    }

    if (record.status === dto.correctedStatus) {
      throw Errors.conflict(
        `Attendance record is already marked as ${dto.correctedStatus}.`,
      );
    }

    const previousStatus = record.status;

    return await this.prisma.$transaction(async (tx) => {
      // 1. Update the current status of the attendance record
      const updatedRecord = await tx.attendanceRecord.update({
        where: { id: dto.attendanceRecordId },
        data: {
          status: dto.correctedStatus,
        },
      });

      // 2. Append immutable attendance_correction row (P-10, IC-14, TC-030)
      const correction = await tx.attendanceCorrection.create({
        data: {
          attendanceRecordId: dto.attendanceRecordId,
          previousStatus,
          correctedStatus: dto.correctedStatus,
          reason: dto.reason.trim(),
          approvedByUserId,
        },
      });

      // 3. Audit log (SC-21)
      await this.audit.log(
        {
          actorUserId: approvedByUserId,
          action: 'ATTENDANCE_RECORD_CORRECTED',
          entityType: 'AttendanceRecord',
          entityId: dto.attendanceRecordId,
          details: {
            previousStatus,
            correctedStatus: dto.correctedStatus,
            reason: dto.reason.trim(),
            correctionId: correction.id,
          },
        },
        tx,
      );

      this.logger.log(
        `Attendance record ${dto.attendanceRecordId} corrected from ${previousStatus} to ${dto.correctedStatus} by user ${approvedByUserId}`,
      );

      return {
        record: updatedRecord,
        correction,
      };
    });
  }

  /**
   * Submit an absence explanation by a student or verified parent (UC-22, FR-011)
   */
  async submitAbsenceExplanation(dto: SubmitAbsenceExplanationDto, submittedByUserId: string) {
    if (!dto.explanationText || dto.explanationText.trim().length === 0) {
      throw Errors.validation('Explanation text cannot be empty.');
    }

    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: dto.attendanceRecordId },
    });

    if (!record) {
      throw Errors.notFound(`Attendance record ${dto.attendanceRecordId} not found.`);
    }
    if (!['AbsentUnexcused', 'AbsentExcused'].includes(record.status)) {
      throw Errors.validation('Only an absence can be explained.');
    }
    // One explanation per absence is with the school at a time; after a rejection a new one may be sent.
    const existing = await this.prisma.absenceExplanation.findFirst({
      where: { attendanceRecordId: dto.attendanceRecordId, status: { in: ['Submitted', 'Approved'] } },
      select: { status: true },
    });
    if (existing) {
      throw Errors.conflict(
        existing.status === 'Approved' ? 'This absence is already excused.' : 'An explanation for this absence is already with the school.',
        'EXPLANATION_ALREADY_SENT',
      );
    }
    if (dto.evidenceFileId) {
      const file = await this.prisma.documentFile.findFirst({
        where: { id: dto.evidenceFileId, uploadedByUserId: submittedByUserId },
        select: { id: true },
      });
      if (!file) throw Errors.notFound('The uploaded document was not found. Please upload it again.');
    }

    return await this.prisma.absenceExplanation.create({
      data: {
        attendanceRecordId: dto.attendanceRecordId,
        submittedByUserId,
        explanationText: dto.explanationText.trim(),
        evidenceFileId: dto.evidenceFileId || null,
        status: 'Submitted',
      },
    });
  }

  /**
   * Review an absence explanation (approve/reject). If approved, marks attendance as AbsentExcused.
   */
  async reviewAbsenceExplanation(dto: ReviewAbsenceExplanationDto, reviewedByUserId: string) {
    const explanation = await this.prisma.absenceExplanation.findUnique({
      where: { id: dto.explanationId },
      include: {
        attendanceRecord: true,
      },
    });

    if (!explanation) {
      throw Errors.notFound(`Absence explanation ${dto.explanationId} not found.`);
    }

    if (explanation.status !== 'Submitted') {
      throw Errors.conflict(`Absence explanation has already been ${explanation.status.toLowerCase()}.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updatedExplanation = await tx.absenceExplanation.update({
        where: { id: dto.explanationId },
        data: {
          status: dto.status,
          reviewedByUserId,
        },
      });

      let correction = null;
      if (dto.status === 'Approved' && explanation.attendanceRecord.status !== 'AbsentExcused') {
        const previousStatus = explanation.attendanceRecord.status;
        await tx.attendanceRecord.update({
          where: { id: explanation.attendanceRecordId },
          data: { status: 'AbsentExcused' },
        });

        correction = await tx.attendanceCorrection.create({
          data: {
            attendanceRecordId: explanation.attendanceRecordId,
            previousStatus,
            correctedStatus: 'AbsentExcused',
            reason: dto.reviewReason || `Approved absence explanation: ${explanation.explanationText.substring(0, 100)}`,
            approvedByUserId: reviewedByUserId,
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: reviewedByUserId,
          action: `ABSENCE_EXPLANATION_${dto.status.toUpperCase()}`,
          entityType: 'AbsenceExplanation',
          entityId: dto.explanationId,
          details: {
            attendanceRecordId: explanation.attendanceRecordId,
            status: dto.status,
            reviewReason: dto.reviewReason,
          },
        },
        tx,
      );

      return {
        explanation: updatedExplanation,
        correction,
      };
    });
  }

  /**
   * Fetch audit history of corrections for an attendance record (TC-030)
   */
  async getRecordCorrections(attendanceRecordId: string) {
    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: attendanceRecordId },
      include: {
        attendanceCorrections: {
          orderBy: { createdAt: 'desc' },
        },
        absenceExplanations: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!record) {
      throw Errors.notFound(`Attendance record ${attendanceRecordId} not found.`);
    }

    return record;
  }
}
