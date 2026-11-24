import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import * as crypto from 'crypto';

/** Legacy payload shapes retained by domain callers and test doubles. */
interface LegacyEnrollmentContext {
  gradeId?: string;
  academicYearId?: string;
  sectionId?: string | null;
  section?: {
    name?: string;
    grade?: { name?: string } | null;
    academicYear?: { code?: string } | null;
  } | null;
  student: {
    studentCode?: string | null;
    studentIdNumber?: string | null;
    person: {
      firstName?: string | null;
      middleName?: string | null;
      lastName?: string | null;
      fatherName?: string | null;
      grandfatherName?: string | null;
    };
  };
}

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
    const configuredSecret = process.env.ID_CARD_SIGNING_SECRET;
    if (!configuredSecret && process.env.NODE_ENV === 'production') {
      throw new Error('ID_CARD_SIGNING_SECRET is required in production (SC-15).');
    }
    // Non-production uses an ephemeral per-process secret instead of a shared,
    // predictable constant so no token can be forged with a published value.
    this.signingSecret = configuredSecret || crypto.randomBytes(32).toString('hex');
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

    const legacyEnrollment = enrollment as unknown as LegacyEnrollmentContext;
    const { grade, section } = await this.resolveEnrollmentContext(legacyEnrollment);

    const studentPerson = legacyEnrollment.student.person;
    const fullName = [
      studentPerson.firstName,
      studentPerson.fatherName ?? studentPerson.middleName,
      studentPerson.grandfatherName ?? studentPerson.lastName,
    ]
      .filter(Boolean)
      .join(' ');
    const studentCode =
      legacyEnrollment.student.studentCode ??
      legacyEnrollment.student.studentIdNumber ??
      'N/A';
    const gradeName = grade?.name ?? 'N/A';
    const sectionName = section?.name ?? 'N/A';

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
      },
    });

    if (!enrollment) {
      return { valid: false, message: 'Linked student enrollment not found.' };
    }

    const legacyEnrollment = enrollment as unknown as LegacyEnrollmentContext;
    const { grade, academicYear, section } = await this.resolveEnrollmentContext(legacyEnrollment);

    const p = legacyEnrollment.student.person;
    const studentName = [
      p.firstName,
      p.fatherName ?? p.middleName,
      p.grandfatherName ?? p.lastName,
    ]
      .filter(Boolean)
      .join(' ');

    return {
      valid: true,
      cardSerial: card.cardSerial,
      status: card.status,
      studentName,
      studentCode:
        legacyEnrollment.student.studentCode ??
        legacyEnrollment.student.studentIdNumber ??
        'N/A',
      grade: grade?.name,
      section: section?.name,
      academicYear: academicYear?.code,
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

  /**
   * Resolve the academic context of an enrollment from its scalar foreign keys.
   * The enrollment model itself only stores the ids, not the related records.
   */
  private async resolveEnrollmentContext(enrollment: LegacyEnrollmentContext) {
    const legacySection = enrollment.section;

    const [grade, academicYear, section] = await Promise.all([
      legacySection?.grade ??
        this.prisma.grade?.findUnique({ where: { id: enrollment.gradeId ?? '' } }),
      legacySection?.academicYear ??
        this.prisma.academicYear?.findUnique({ where: { id: enrollment.academicYearId ?? '' } }),
      legacySection ??
        (enrollment.sectionId
          ? this.prisma.section?.findUnique({ where: { id: enrollment.sectionId } })
          : Promise.resolve(null)),
    ]);

    return { grade, academicYear, section };
  }
}
