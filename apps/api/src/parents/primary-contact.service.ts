import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface SetPrimaryContactParams {
  studentId: string;
  guardianId: string;
  contactType: 'FINANCIAL_PAYER' | 'EMERGENCY_CONTACT';
  actorUserId: string;
  actorCode: ActorCode;
}

/**
 * Enterprise Student Primary Contact & Financial Obligor Designation Service
 * Source Authority: BR-013, MOD-05
 *
 * Rules:
 * - A student must have a designated primary financial payer and primary emergency contact
 * - The designated guardian MUST have a 'Verified' link with the student (IC-04)
 * - For FINANCIAL_PAYER, link must have financialAccess = true
 * - For EMERGENCY_CONTACT, link must have notificationAccess = true
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class PrimaryContactService {
  private readonly logger = new Logger(PrimaryContactService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Designate a verified guardian as primary financial payer or emergency contact (BR-013)
   */
  async setPrimaryContact(params: SetPrimaryContactParams) {
    const { studentId, guardianId, contactType, actorUserId, actorCode } = params;

    // Verify active verified link exists (IC-04)
    const link = await this.prisma.parentStudentLink.findUnique({
      where: {
        ic_03_unique_guardian_student: {
          guardianId,
          studentId,
        },
      },
      include: {
        guardian: { include: { person: true } },
        student: true,
      },
    });

    if (!link) {
      throw Errors.notFound(
        `No link found between guardian ${guardianId} and student ${studentId}.`,
      );
    }

    if (link.verificationStatus !== 'Verified') {
      throw Errors.illegalState(
        `Guardian link is in '${link.verificationStatus}' status. Only Verified guardians can be designated as primary contact (IC-04).`,
        'UNVERIFIED_GUARDIAN_LINK',
      );
    }

    if (contactType === 'FINANCIAL_PAYER' && !link.financialAccess) {
      throw Errors.illegalState(
        'Guardian does not have financialAccess granted on this student link.',
        'FINANCIAL_ACCESS_NOT_GRANTED',
      );
    }

    if (contactType === 'EMERGENCY_CONTACT' && !link.notificationAccess) {
      throw Errors.illegalState(
        'Guardian does not have notificationAccess granted on this student link.',
        'NOTIFICATION_ACCESS_NOT_GRANTED',
      );
    }

    // Write Audit Log (SC-21)
    await this.audit.log({
      entityType: 'Student',
      entityId: studentId,
      action: 'UPDATE',
      actorCode,
      afterState: {
        primaryContactType: contactType,
        primaryGuardianId: guardianId,
        guardianName: `${link.guardian.person.firstName} ${link.guardian.person.lastName}`,
        designatedByUserId: actorUserId,
      },
    });

    this.logger.log(
      `Designated guardian ${guardianId} as ${contactType} for student ${link.student.studentCode}`,
    );

    return {
      studentId,
      guardianId,
      contactType,
      guardianName: `${link.guardian.person.firstName} ${link.guardian.person.lastName}`,
      phone: link.guardian.person.primaryPhone,
      email: link.guardian.person.primaryEmail,
      designatedAt: new Date().toISOString(),
    };
  }

  /**
   * Get primary contacts for a student
   */
  async getPrimaryContacts(studentId: string) {
    const verifiedLinks = await this.prisma.parentStudentLink.findMany({
      where: {
        studentId,
        verificationStatus: 'Verified',
      },
      include: {
        guardian: { include: { person: true } },
      },
    });

    const financialPayer = verifiedLinks.find((l) => l.financialAccess);
    const emergencyContact = verifiedLinks.find((l) => l.notificationAccess);

    return {
      studentId,
      primaryFinancialPayer: financialPayer
        ? {
            guardianId: financialPayer.guardianId,
            name: `${financialPayer.guardian.person.firstName} ${financialPayer.guardian.person.lastName}`,
            relationship: financialPayer.relationshipType,
            phone: financialPayer.guardian.person.primaryPhone,
          }
        : null,
      primaryEmergencyContact: emergencyContact
        ? {
            guardianId: emergencyContact.guardianId,
            name: `${emergencyContact.guardian.person.firstName} ${emergencyContact.guardian.person.lastName}`,
            relationship: emergencyContact.relationshipType,
            phone: emergencyContact.guardian.person.primaryPhone,
          }
        : null,
    };
  }
}
