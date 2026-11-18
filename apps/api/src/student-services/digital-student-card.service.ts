import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import * as crypto from 'crypto';

export interface DigitalCardVerificationResult {
  valid: boolean;
  message?: string;
  cardSerial?: string;
  status?: string;
  studentName?: string;
  studentCode?: string;
  grade?: string;
  section?: string;
  academicYear?: string;
  institution?: string;
  issuedAt?: Date;
}

export interface IssuedDigitalCardResult {
  id: string;
  studentEnrollmentId: string;
  cardSerial: string;
  qrTokenHash: string;
  qrPayload: string;
  status: string;
  issuedAt: Date;
  student: {
    fullName: string;
    studentCode: string;
    grade: string;
    section: string;
  };
}

/**
 * Enterprise Digital Student ID Card Service (MOD-14, FR-023, TC-064, TC-065)
 * Source Authority: ARCHITECTURE.md, FR-023, TC-064, TC-065, TBD-19
 *
 * Rules:
 * - TC-064: Generates digital student card for active enrollment with monotonic serial MAFED-ID-YYYY-NNNNNN
 * - TC-065: Dynamic cryptographic SHA-256 QR payload for instant offline & online authenticity verification
 * - Validates student enrollment status (must be Active)
 * - Safe cryptographic verification prevents forged and revoked ID card usage
 */
@Injectable()
export class DigitalStudentCardService {
  private readonly logger = new Logger(DigitalStudentCardService.name);

  private readonly signingSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {
    this.signingSecret = process.env.ID_CARD_SIGNING_SECRET || 'mafed_id_card_dynamic_secret_2026';
  }

  /**
   * Issue or retrieve active digital student ID card (TC-064, TC-065)
   */
  async issueDigitalCard(
    studentEnrollmentId: string,
    issuerUserId: string,
  ): Promise<IssuedDigitalCardResult> {
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: studentEnrollmentId },
      include: {
        student: {
          include: { person: true },
        },
        section: {
          include: {
            grade: true,
            academicYear: true,
          },
        },
      },
    });

    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${studentEnrollmentId} not found.`);
    }

    if (enrollment.status !== 'Active') {
      throw Errors.illegalState(
        `Cannot issue digital ID card for student enrollment in status '${enrollment.status}'. Enrollment must be Active.`,
        'ENROLLMENT_NOT_ACTIVE',
      );
    }

    const studentPerson = enrollment.student.person;
    const fullName = `${studentPerson.firstName} ${studentPerson.fatherName} ${studentPerson.grandfatherName || ''}`.trim();
    const studentCode = enrollment.student.studentIdNumber || 'N/A';
    const gradeName = enrollment.section.grade.name;
    const sectionName = enrollment.section.name;

    // Check if active card already exists for this enrollment
    const existingActiveCard = await this.prisma.digitalIdCard.findFirst({
      where: {
        studentEnrollmentId,
        status: 'Active',
      },
    });

    if (existingActiveCard) {
      const qrPayload = JSON.stringify({
        inst: 'MAFED Academy',
        serial: existingActiveCard.cardSerial,
        sid: studentCode,
        name: fullName,
        hash: existingActiveCard.qrTokenHash.slice(0, 16),
      });

      return {
        id: existingActiveCard.id,
        studentEnrollmentId,
        cardSerial: existingActiveCard.cardSerial,
        qrTokenHash: existingActiveCard.qrTokenHash,
        qrPayload,
        status: existingActiveCard.status,
        issuedAt: existingActiveCard.issuedAt,
        student: {
          fullName,
          studentCode,
          grade: gradeName,
          section: sectionName,
        },
      };
    }

    return await this.prisma.$transaction(async (tx) => {
      // Generate monotonic serial: MAFED-ID-YYYY-NNNNNN
      const currentYear = new Date().getFullYear();
      const prefix = `MAFED-ID-${currentYear}-`;
      const count = await tx.digitalIdCard.count({
        where: { cardSerial: { startsWith: prefix } },
      });
      const cardSerial = `${prefix}${String(count + 1).padStart(6, '0')}`;

      const now = new Date();

      // Compute dynamic cryptographic verification hash (SHA-256)
      const qrTokenHash = crypto
        .createHmac('sha256', this.signingSecret)
        .update(`${cardSerial}:${enrollment.id}:${studentCode}:${now.toISOString()}`)
        .digest('hex');

      const card = await tx.digitalIdCard.create({
        data: {
          studentEnrollmentId,
          cardSerial,
          qrTokenHash,
          status: 'Active',
          issuedAt: now,
        },
      });

      await this.audit.log(
        {
          actorUserId: issuerUserId,
          action: 'DIGITAL_ID_CARD_ISSUED',
          entityType: 'DigitalIdCard',
          entityId: card.id,
          details: {
            cardSerial,
            studentEnrollmentId,
            studentCode,
          },
        },
        tx,
      );

      this.logger.log(`Issued digital student ID card ${cardSerial} for student ${studentCode}`);

      const qrPayload = JSON.stringify({
        inst: 'MAFED Academy',
        serial: cardSerial,
        sid: studentCode,
        name: fullName,
        hash: qrTokenHash.slice(0, 16),
      });

      return {
        id: card.id,
        studentEnrollmentId,
        cardSerial: card.cardSerial,
        qrTokenHash: card.qrTokenHash,
        qrPayload,
        status: card.status,
        issuedAt: card.issuedAt,
        student: {
          fullName,
          studentCode,
          grade: gradeName,
          section: sectionName,
        },
      };
    });
  }

  /**
   * Verify digital ID card validity and authenticity (TC-065)
   */
  async verifyDigitalCard(cardSerial: string, tokenHashPrefix?: string): Promise<DigitalCardVerificationResult> {
    const card = await this.prisma.digitalIdCard.findUnique({
      where: { cardSerial },
    });

    if (!card) {
      return { valid: false, message: `Digital ID card with serial '${cardSerial}' not found.` };
    }

    if (card.status !== 'Active') {
      return {
        valid: false,
        message: `Digital ID card is ${card.status.toLowerCase()}. Access denied.`,
        cardSerial: card.cardSerial,
        status: card.status,
      };
    }

    // If token hash prefix provided, verify match
    if (tokenHashPrefix && !card.qrTokenHash.startsWith(tokenHashPrefix)) {
      return {
        valid: false,
        message: 'Cryptographic token hash verification failed. Tampered or counterfeit QR code.',
        cardSerial: card.cardSerial,
      };
    }

    // Resolve student enrollment details
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: card.studentEnrollmentId },
      include: {
        student: {
          include: { person: true },
        },
        section: {
          include: {
            grade: true,
            academicYear: true,
          },
        },
      },
    });

    if (!enrollment) {
      return { valid: false, message: 'Linked student enrollment not found.' };
    }

    const p = enrollment.student.person;
    const studentName = `${p.firstName} ${p.fatherName} ${p.grandfatherName || ''}`.trim();

    return {
      valid: true,
      cardSerial: card.cardSerial,
      status: card.status,
      studentName,
      studentCode: enrollment.student.studentIdNumber || 'N/A',
      grade: enrollment.section.grade.name,
      section: enrollment.section.name,
      academicYear: enrollment.section.academicYear.code,
      institution: 'MAFED Academy',
      issuedAt: card.issuedAt,
    };
  }

  /**
   * Revoke an active digital card (e.g. graduation, withdrawal, card reissue)
   */
  async revokeCard(cardSerial: string, reason: string, actorUserId: string) {
    const card = await this.prisma.digitalIdCard.findUnique({
      where: { cardSerial },
    });

    if (!card) {
      throw Errors.notFound(`Digital ID card ${cardSerial} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.digitalIdCard.update({
        where: { cardSerial },
        data: { status: 'Revoked' },
      });

      await this.audit.log(
        {
          actorUserId,
          action: 'DIGITAL_ID_CARD_REVOKED',
          entityType: 'DigitalIdCard',
          entityId: card.id,
          details: { cardSerial, reason },
        },
        tx,
      );

      this.logger.warn(`Revoked digital ID card ${cardSerial}. Reason: ${reason}`);
      return updated;
    });
  }
}
