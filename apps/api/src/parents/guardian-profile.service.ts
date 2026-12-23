import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface UpdateGuardianProfileDto {
  occupation?: string;
  preferredChannel?: 'SMS' | 'EMAIL' | 'PORTAL';
  primaryPhone?: string;
  primaryEmail?: string;
}

/**
 * Enterprise Guardian Profile Management Service
 * Source Authority: MOD-05, BR-013
 *
 * Rules:
 * - Ensures 1:1 mapping between Person and Guardian entity
 * - Manages guardian contact details and notification channel preferences
 * - Provides verified children lookup scoped to guardian
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class GuardianProfileService {
  private readonly logger = new Logger(GuardianProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Retrieve guardian profile by guardian ID
   */
  async getGuardianProfile(guardianId: string) {
    const guardian = await this.prisma.guardian.findUnique({
      where: { id: guardianId },
      include: {
        person: true,
      },
    });

    if (!guardian) {
      throw Errors.notFound(`Guardian profile ${guardianId} not found.`);
    }

    return guardian;
  }

  /**
   * Retrieve or create guardian record for a given Person (MOD-05, BR-013)
   */
  async getOrCreateGuardianForPerson(
    personId: string,
    initialData?: { occupation?: string; preferredChannel?: string },
  ) {
    const existing = await this.prisma.guardian.findUnique({
      where: { personId },
      include: { person: true },
    });

    if (existing) {
      return existing;
    }

    const person = await this.prisma.person.findUnique({
      where: { id: personId },
    });

    if (!person) {
      throw Errors.notFound(`Person ${personId} does not exist.`);
    }

    const created = await this.prisma.guardian.create({
      data: {
        personId,
        occupation: initialData?.occupation,
        preferredChannel: initialData?.preferredChannel || 'SMS',
      },
      include: { person: true },
    });

    this.logger.log(`Created guardian entity for person ${personId} (${created.id})`);
    return created;
  }

  /**
   * Update guardian profile and contact information (BR-013)
   */
  async updateGuardianProfile(
    guardianId: string,
    data: UpdateGuardianProfileDto,
    actorUserId: string,
  ) {
    const guardian = await this.prisma.guardian.findUnique({
      where: { id: guardianId },
      include: { person: true },
    });

    if (!guardian) {
      throw Errors.notFound(`Guardian ${guardianId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Update Guardian record
      const updatedGuardian = await tx.guardian.update({
        where: { id: guardianId },
        data: {
          occupation: data.occupation !== undefined ? data.occupation : guardian.occupation,
          preferredChannel: data.preferredChannel || guardian.preferredChannel,
        },
      });

      // 2. Update Person contact info if provided
      if (data.primaryPhone || data.primaryEmail) {
        await tx.person.update({
          where: { id: guardian.personId },
          data: {
            primaryPhone: data.primaryPhone || guardian.person.primaryPhone,
            primaryEmail: data.primaryEmail || guardian.person.primaryEmail,
          },
        });
      }

      // 3. Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'Guardian',
          entityId: guardianId,
          action: 'UPDATE',
          actorCode: ActorCode.ACT_12, // Parent/Guardian
          beforeState: {
            occupation: guardian.occupation,
            preferredChannel: guardian.preferredChannel,
            primaryPhone: guardian.person.primaryPhone,
          },
          afterState: {
            occupation: updatedGuardian.occupation,
            preferredChannel: updatedGuardian.preferredChannel,
            primaryPhone: data.primaryPhone || guardian.person.primaryPhone,
          },
        },
        tx,
      );

      return updatedGuardian;
    });
  }

  /**
   * Get all linked children for a guardian with verification status (IC-04)
   */
  async getGuardianChildren(guardianId: string) {
    return await this.findChildren({ guardianId });
  }

  /** The signed-in guardian's children in one query; the guardian record is created only when it is missing. */
  async getChildrenOfPerson(personId: string) {
    const links = await this.findChildren({ guardian: { personId } });
    if (links.length === 0) await this.getOrCreateGuardianForPerson(personId);
    return links;
  }

  private async findChildren(where: { guardianId: string } | { guardian: { personId: string } }) {
    const links = await this.prisma.parentStudentLink.findMany({
      where,
      include: {
        student: {
          include: {
            person: true,
            enrollments: {
              where: { status: 'Active' },
            },
          },
        },
      },
    });

    return links;
  }
}
