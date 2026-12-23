import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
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
  verifyUrl: string;
  status: string;
  issuedAt: Date;
  validUntil?: Date | null;
  student: {
    fullName: string;
    studentCode: string;
    grade: string;
    section: string;
  };
}

/** Address in the card's QR code. The code after the dot proves the card is genuine; the serial alone is guessable. */
export function cardVerifyPath(card: { cardSerial: string; qrTokenHash: string }): string {
  return `/verify/id-card/${encodeURIComponent(`${card.cardSerial}.${card.qrTokenHash.slice(0, 16)}`)}`;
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
    @Optional() private readonly realtime?: RealtimeService,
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
    const [enrollment, existingActiveCard] = await Promise.all([
      this.prisma.studentEnrollment.findUnique({
        where: { id: studentEnrollmentId },
        include: {
          student: {
            include: { person: true },
          },
        },
      }),
      // An active card of this enrollment is returned as it is.
      this.prisma.digitalIdCard.findFirst({
        where: {
          studentEnrollmentId,
          status: 'Active',
        },
      }),
    ]);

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
        verifyUrl: cardVerifyPath(existingActiveCard),
        status: existingActiveCard.status,
        issuedAt: existingActiveCard.issuedAt,
        validUntil: existingActiveCard.validUntil ?? null,
        student: {
          fullName,
          studentCode,
          grade: gradeName,
          section: sectionName,
        },
      };
    }

    return await this.prisma.$transaction(async (tx) => {
      // Generate monotonic serial: MAFED-ID-YYYY-NNNNNN (with collision guard inside transaction)
      const currentYear = new Date().getFullYear();
      const prefix = `MAFED-ID-${currentYear}-`;
      const latest = await tx.digitalIdCard.findMany({
        where: { cardSerial: { startsWith: prefix } },
        orderBy: { cardSerial: 'desc' },
        select: { cardSerial: true },
        take: 1,
      });
      const lastSeq = latest[0]?.cardSerial
        ? Number.parseInt(latest[0].cardSerial.slice(prefix.length), 10)
        : 0;
      const cardSerial = `${prefix}${String((Number.isFinite(lastSeq) && lastSeq > 0 ? lastSeq : 0) + 1).padStart(6, '0')}`;

      const now = new Date();
      const validUntil = new Date(currentYear + 1, 7, 31);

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
          issuedByUserId: issuerUserId,
          validUntil,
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

      this.realtime?.publish({ domain: 'registrar', action: 'DIGITAL_ID_ISSUED' });
      this.realtime?.publish({ domain: 'students', action: 'DIGITAL_ID_ISSUED' });

      return {
        id: card.id,
        studentEnrollmentId,
        cardSerial: card.cardSerial,
        qrTokenHash: card.qrTokenHash,
        qrPayload,
        verifyUrl: cardVerifyPath(card),
        status: card.status,
        issuedAt: card.issuedAt,
        validUntil,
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
   * Reissue an active card: revokes old active card(s) and generates a fresh serial & cryptographic QR token.
   */
  async reissueDigitalCard(
    studentEnrollmentId: string,
    reason: string | undefined,
    issuerUserId: string,
  ): Promise<IssuedDigitalCardResult> {
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: studentEnrollmentId },
      include: {
        student: { include: { person: true } },
      },
    });

    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${studentEnrollmentId} not found.`);
    }
    if (enrollment.status !== 'Active') {
      throw Errors.illegalState(
        `Cannot reissue digital ID card for student enrollment in status '${enrollment.status}'. Enrollment must be Active.`,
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

    return await this.prisma.$transaction(async (tx) => {
      const prevCards = await tx.digitalIdCard.findMany({
        where: { studentEnrollmentId, status: 'Active' },
        orderBy: { issuedAt: 'desc' },
      });

      const now = new Date();
      const revokeNote = reason?.trim() || 'Replaced by Registrar Office reissue';
      if (prevCards.length > 0) {
        await tx.digitalIdCard.updateMany({
          where: { id: { in: prevCards.map((prev) => prev.id) } },
          data: {
            status: 'Revoked',
            revokedAt: now,
            revokedReason: revokeNote,
          },
        });
      }

      const currentYear = now.getFullYear();
      const prefix = `MAFED-ID-${currentYear}-`;
      let count = await tx.digitalIdCard.count({
        where: { cardSerial: { startsWith: prefix } },
      });
      const serialOf = (n: number) => `${prefix}${String(n).padStart(6, '0')}`;
      // First free serial after the count; the serials from there on are read once.
      const later = await tx.digitalIdCard.findMany({
        where: { cardSerial: { startsWith: prefix, gte: serialOf(count + 1) } },
        orderBy: { cardSerial: 'asc' },
        select: { cardSerial: true },
        take: 5000,
      });
      const taken = new Set(later.map((c) => c.cardSerial));
      while (taken.has(serialOf(count + 1))) count += 1;
      const cardSerial = serialOf(count + 1);

      const validUntil = new Date(currentYear + 1, 7, 31);
      const qrTokenHash = crypto
        .createHmac('sha256', this.signingSecret)
        .update(`${cardSerial}:${enrollment.id}:${studentCode}:${now.toISOString()}:REISSUE`)
        .digest('hex');

      const card = await tx.digitalIdCard.create({
        data: {
          studentEnrollmentId,
          cardSerial,
          qrTokenHash,
          status: 'Active',
          issuedAt: now,
          reissuedFromId: prevCards[0]?.id ?? null,
          issuedByUserId: issuerUserId,
          validUntil,
        },
      });

      await this.audit.log(
        {
          actorUserId: issuerUserId,
          action: 'DIGITAL_ID_CARD_REISSUED',
          entityType: 'DigitalIdCard',
          entityId: card.id,
          details: {
            cardSerial,
            previousSerial: prevCards[0]?.cardSerial ?? null,
            studentEnrollmentId,
            studentCode,
            reason: revokeNote,
          },
        },
        tx,
      );

      const qrPayload = JSON.stringify({
        inst: 'MAFED Academy',
        serial: cardSerial,
        sid: studentCode,
        name: fullName,
        hash: qrTokenHash.slice(0, 16),
      });

      this.realtime?.publish({ domain: 'registrar', action: 'DIGITAL_ID_REISSUED' });
      this.realtime?.publish({ domain: 'students', action: 'DIGITAL_ID_REISSUED' });

      return {
        id: card.id,
        studentEnrollmentId,
        cardSerial: card.cardSerial,
        qrTokenHash: card.qrTokenHash,
        qrPayload,
        verifyUrl: cardVerifyPath(card),
        status: card.status,
        issuedAt: card.issuedAt,
        validUntil,
        student: {
          fullName,
          studentCode,
          grade: grade?.name ?? 'N/A',
          section: section?.name ?? 'N/A',
        },
      };
    });
  }

  /**
   * Registrar Digital ID Card Registry with real student/enrollment search & filtering.
   */
  async listCardsForRegistrar(filters?: {
    q?: string;
    academicYearId?: string;
    gradeId?: string;
    sectionId?: string;
    registrationStatus?: string;
    cardStatus?: string;
  }) {
    const cleanQ = String(filters?.q || '').trim().toLowerCase();

    const [enrollments, cards, years, grades, sections, streams] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        orderBy: [{ enrolledAt: 'desc' }],
        take: 400,
        include: {
          student: {
            include: { person: true },
          },
        },
      }),
      this.prisma.digitalIdCard.findMany({
        orderBy: [{ issuedAt: 'desc' }],
      }),
      this.prisma.academicYear.findMany({ orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }] }),
      this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
      this.prisma.section.findMany({
        where: { isActive: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.stream.findMany(),
    ]);

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const streamMap = new Map(streams.map((st) => [st.id, st]));

    const cardsByEnrollment = new Map<string, any[]>();
    for (const c of cards) {
      const list = cardsByEnrollment.get(c.studentEnrollmentId) || [];
      list.push(c);
      cardsByEnrollment.set(c.studentEnrollmentId, list);
    }

    const mapped = enrollments
      .map((enr) => {
        const person = enr.student.person;
        const fullName = [person.firstName, person.middleName, person.lastName]
          .filter(Boolean)
          .join(' ')
          .trim();
        const ay = yearMap.get(enr.academicYearId);
        const gradeObj = gradeMap.get(enr.gradeId);
        const sectionObj = enr.sectionId ? sectionMap.get(enr.sectionId) : null;
        const streamObj = enr.streamId ? streamMap.get(enr.streamId) : null;
        const enrCards = cardsByEnrollment.get(enr.id) || [];
        const activeCard = enrCards.find((c) => c.status === 'Active') || null;
        const latestCard = activeCard || enrCards[0] || null;
        const derivedStatus = activeCard
          ? 'Active'
          : latestCard
          ? latestCard.status
          : 'Unissued';

        return {
          enrollmentId: enr.id,
          studentId: enr.studentId,
          studentCode: enr.student.studentCode,
          fullName,
          firstName: person.firstName,
          lastName: person.lastName,
          gender: person.gender,
          lifecycleStatus: enr.student.currentLifecycleStatus,
          enrollmentStatus: enr.status,
          pathway: enr.pathway,
          academicYearId: enr.academicYearId,
          academicYear: ay?.name || ay?.code || '',
          gradeId: enr.gradeId,
          gradeName: gradeObj?.name || 'Enrolled',
          sectionId: enr.sectionId,
          sectionName: sectionObj?.name || 'Pending Placement',
          streamName: streamObj?.name || 'General Curriculum',
          campus: 'MAFED Academy Main Campus',
          cardStatus: derivedStatus,
          card: latestCard
            ? {
                id: latestCard.id,
                cardSerial: latestCard.cardSerial,
                qrTokenHash: latestCard.qrTokenHash,
                verifyUrl: cardVerifyPath(latestCard),
                status: latestCard.status,
                issuedAt: latestCard.issuedAt,
                validUntil: latestCard.validUntil,
                revokedAt: latestCard.revokedAt,
                revokedReason: latestCard.revokedReason,
              }
            : null,
          cardHistory: enrCards.map((c) => ({
            id: c.id,
            cardSerial: c.cardSerial,
            status: c.status,
            issuedAt: c.issuedAt,
            revokedAt: c.revokedAt,
            revokedReason: c.revokedReason,
          })),
        };
      })
      .filter((item) => {
        if (cleanQ) {
          const hit =
            item.fullName.toLowerCase().includes(cleanQ) ||
            item.studentCode.toLowerCase().includes(cleanQ) ||
            (item.card?.cardSerial || '').toLowerCase().includes(cleanQ);
          if (!hit) return false;
        }
        if (filters?.academicYearId && filters.academicYearId !== 'ALL') {
          if (item.academicYearId !== filters.academicYearId) return false;
        }
        if (filters?.gradeId && filters.gradeId !== 'ALL') {
          if (item.gradeId !== filters.gradeId) return false;
        }
        if (filters?.sectionId && filters.sectionId !== 'ALL') {
          if (item.sectionId !== filters.sectionId) return false;
        }
        if (filters?.registrationStatus && filters.registrationStatus !== 'ALL') {
          const target = filters.registrationStatus.toLowerCase();
          if (
            item.enrollmentStatus.toLowerCase() !== target &&
            item.lifecycleStatus.toLowerCase() !== target
          ) {
            return false;
          }
        }
        if (filters?.cardStatus && filters.cardStatus !== 'ALL') {
          if (item.cardStatus.toLowerCase() !== filters.cardStatus.toLowerCase()) {
            return false;
          }
        }
        return true;
      });

    return {
      success: true,
      stats: {
        totalEligible: mapped.length,
        activeCards: mapped.filter((i) => i.cardStatus === 'Active').length,
        unissuedCards: mapped.filter((i) => i.cardStatus === 'Unissued').length,
        revokedCards: mapped.filter((i) => i.cardStatus === 'Revoked' || i.cardStatus === 'Expired').length,
      },
      academicYears: years,
      grades,
      sections,
      items: mapped,
    };
  }

  /**
   * Verify digital ID card validity and authenticity (TC-065)
   */
  async verifyDigitalCard(serialOrQrValue: string, tokenHashPrefix?: string): Promise<DigitalCardVerificationResult> {
    // The QR code holds "<serial>.<code>" (see cardVerifyPath).
    const [cardSerial = '', codeFromQr] = serialOrQrValue.trim().split('.', 2);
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

    // The QR code carries the first 16 hex characters of the token hash. Card serials are
    // sequential, so the serial alone must never reveal who holds the card: the prefix is required.
    const prefix = String(tokenHashPrefix || codeFromQr || '').trim().toLowerCase();
    if (!prefix) {
      return {
        valid: false,
        message: 'Scan the QR code on the card to check it. The card number alone does not prove that a card is genuine.',
        cardSerial: card.cardSerial,
      };
    }
    if (prefix.length < 16 || !card.qrTokenHash.toLowerCase().startsWith(prefix)) {
      return {
        valid: false,
        message: 'This code does not belong to a genuine card. The card may be a copy or may have been changed.',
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
    if (card.status === 'Revoked') {
      throw Errors.conflict(`Digital ID card ${cardSerial} is already revoked.`, 'CARD_ALREADY_REVOKED');
    }
    const cleanReason = reason?.trim() || '';
    if (cleanReason.length < 5) {
      throw Errors.validation('Provide a revocation reason of at least 5 characters.');
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.digitalIdCard.update({
        where: { cardSerial },
        data: {
          status: 'Revoked',
          revokedAt: new Date(),
          revokedReason: cleanReason,
        },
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
      this.realtime?.publish({ domain: 'registrar', action: 'DIGITAL_ID_REVOKED' });
      this.realtime?.publish({ domain: 'students', action: 'DIGITAL_ID_REVOKED' });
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
