import { Injectable, Logger, Optional } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as argon2 from 'argon2';
import { Prisma } from '@prisma/client';
import {
  ActorCode,
  Errors,
  OutboxEventType,
  type ParentLinkStatusChangedPayload,
} from '@mafed/shared';
import { PrismaService, runWithConcurrency } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { AccountService } from '../auth/account.service.js';
import { IamMailerService, type EmailDispatchResult } from '../iam/iam-mailer.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { AcademicRecordsService } from '../portals/academic-records.service.js';

export interface GuardianInputDto {
  guardianId?: string;
  fullName: string;
  email: string;
  phone: string;
  relationshipType: string;
  nationalId?: string;
  address?: string;
  occupation?: string;
  preferredChannel?: 'SMS' | 'EMAIL' | 'PORTAL';
  legalDocumentFileId?: string;
  isPrimary?: boolean;
  effectiveDate?: string;
  remarks?: string;
  verifyImmediately?: boolean;
  academicAccess?: boolean;
  financialAccess?: boolean;
  notificationAccess?: boolean;
}

@Injectable()
export class GuardianManagementService {
  private readonly logger = new Logger(GuardianManagementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accountService: AccountService,
    private readonly mailer: IamMailerService,
    private readonly outbox: OutboxService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly academicRecords?: AcademicRecordsService,
  ) {}

  private formatPersonName(person?: {
    firstName?: string | null;
    middleName?: string | null;
    lastName?: string | null;
  } | null): string {
    if (!person) return '';
    return [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ').trim();
  }

  private splitFullName(fullName: string) {
    const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
    const parts = clean.split(' ').filter(Boolean);
    const firstName = parts[0] || clean || 'Guardian';
    const middleName = parts.length >= 3 ? parts[1]! : '';
    const lastName = parts.length >= 3 ? parts.slice(2).join(' ') : parts[1] || 'Guardian';
    return { firstName, middleName, lastName, clean };
  }

  private async ensureUniqueUsername(baseName: string): Promise<string> {
    const slug = baseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 30) || 'guardian';
    let candidate = slug;
    let suffix = 1;
    while (await this.prisma.userAccount.findUnique({ where: { username: candidate } })) {
      suffix += 1;
      candidate = `${slug.slice(0, 24)}.${suffix}`;
    }
    return candidate;
  }

  private normalizeRelationship(rel?: string): string {
    const clean = String(rel || '').trim();
    if (!clean) return 'LegalGuardian';
    const lower = clean.toLowerCase();
    if (lower === 'father') return 'Father';
    if (lower === 'mother') return 'Mother';
    if (lower.includes('legal')) return 'LegalGuardian';
    if (lower === 'other') return 'Other';
    if (lower === 'sponsor') return 'Sponsor';
    return clean;
  }

  private async ensureUserRole(
    client: PrismaService | Prisma.TransactionClient,
    userId: string,
    roleId: string,
    assignedByUserId?: string,
  ): Promise<void> {
    const existing = await client.userRole.findFirst({
      where: { userId, roleId },
    });
    if (existing) {
      if (existing.revokedAt) {
        await client.userRole.update({
          where: { id: existing.id },
          data: { revokedAt: null },
        });
      }
      return;
    }
    await client.userRole.create({
      data: {
        userId,
        roleId,
        assignedByUserId: assignedByUserId ?? null,
      },
    });
  }

  private publishSync(action: string, targetId?: string) {
    this.realtime?.publish({ domain: 'registrar', action, targetStudentId: targetId });
    this.realtime?.publish({ domain: 'parents', action, targetStudentId: targetId });
  }

  async dispatchGuardianActivationInvite(params: {
    guardianId: string;
    userId: string;
    username: string;
    toEmail: string;
    fullName: string;
    actorUserId: string;
    actorCode: string;
  }): Promise<EmailDispatchResult & { expiresAt: string; toEmail: string }> {
    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(72);

    await this.prisma.activationToken.create({
      data: {
        userId: params.userId,
        tokenHash,
        purpose: 'Activation',
        channel: 'Email',
        expiresAt,
      },
    });

    const mail = await this.mailer.sendActivationInvite({
      toEmail: params.toEmail,
      fullName: params.fullName,
      username: params.username,
      roleTitle: 'Parent / Legal Guardian',
      activationToken: rawToken,
      expiresAt,
      purpose: 'Activation',
    });

    await this.audit.log({
      entityType: 'Guardian',
      entityId: params.guardianId,
      eventCategory: 'Auth',
      action: 'GUARDIAN_ACTIVATION_EMAIL',
      actorUserId: params.actorUserId,
      actorCode: params.actorCode,
      afterState: {
        toEmail: params.toEmail,
        username: params.username,
        emailSent: mail.sent,
        emailStatus: mail.status,
        emailError: mail.error || null,
        messageId: mail.messageId || null,
      },
    });

    return {
      ...mail,
      toEmail: params.toEmail,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async provisionOrLinkGuardianForStudent(
    input: GuardianInputDto & { studentId: string; studentCode?: string },
    caller: { userId: string; actorCode: string },
  ) {
    const cleanEmail = String(input.email || '').trim().toLowerCase();
    const cleanPhone = String(input.phone || '').trim();
    const relationshipType = this.normalizeRelationship(input.relationshipType);
    const { firstName, middleName, lastName, clean: cleanName } = this.splitFullName(input.fullName);

    if (!cleanName || cleanName.length < 2) {
      throw Errors.validation('Guardian full name is required.');
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw Errors.validation('Valid guardian email address is required for account activation.');
    }
    if (!cleanPhone || cleanPhone.length < 7) {
      throw Errors.validation('Guardian phone number is required.');
    }

    const student = await this.prisma.student.findUnique({
      where: { id: input.studentId },
      include: { person: true },
    });
    if (!student) {
      throw Errors.notFound('Target student record not found.');
    }

    if (
      student.person.primaryEmail &&
      student.person.primaryEmail.trim().toLowerCase() === cleanEmail
    ) {
      throw Errors.validation(
        `Guardian email '${cleanEmail}' cannot match the student's own email. Guardians must have an independent account.`,
      );
    }

    const guardianRole = await this.prisma.role.findUnique({ where: { code: ActorCode.ACT_12 } });
    if (!guardianRole) {
      throw Errors.notFound('Guardian role ACT-12 is not configured in the database.');
    }

    let guardian = input.guardianId
      ? await this.prisma.guardian.findUnique({
          where: { id: input.guardianId },
          include: { person: { include: { userAccount: true } } },
        })
      : null;

    if (!guardian) {
      guardian = await this.prisma.guardian.findFirst({
        where: {
          OR: [
            { person: { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } } },
            { person: { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } } },
            ...(cleanPhone.length >= 9 ? [{ person: { primaryPhone: cleanPhone } }] : []),
          ],
        },
        include: { person: { include: { userAccount: true } } },
      });
    }

    let reusedExistingGuardian = Boolean(guardian);
    let userAccount = guardian?.person?.userAccount || null;

    if (!guardian) {
      const conflictingPerson = await this.prisma.person.findFirst({
        where: {
          OR: [
            { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } },
            { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } },
          ],
        },
        include: { student: true, userAccount: true, guardian: true },
      });

      if (conflictingPerson?.student) {
        throw Errors.conflict(
          `Email '${cleanEmail}' belongs to an enrolled student account and cannot be used for an independent guardian.`,
        );
      }

      if (conflictingPerson?.guardian) {
        guardian = await this.prisma.guardian.findUnique({
          where: { id: conflictingPerson.guardian.id },
          include: { person: { include: { userAccount: true } } },
        });
        reusedExistingGuardian = true;
        userAccount = guardian?.person?.userAccount || null;
      } else if (conflictingPerson) {
        const placeholderHash = await argon2.hash(crypto.randomBytes(24).toString('hex'), {
          type: argon2.argon2id,
        });
        const username =
          conflictingPerson.userAccount?.username || (await this.ensureUniqueUsername(cleanName));

        const provisioned = await this.prisma.$transaction(async (tx) => {
          const g = await tx.guardian.create({
            data: {
              personId: conflictingPerson.id,
              occupation: input.occupation?.trim() || null,
              preferredChannel: input.preferredChannel || 'EMAIL',
              nationalId: input.nationalId?.trim() || null,
              address: input.address?.trim() || null,
              defaultRelationship: relationshipType,
            },
          });

          let acct = conflictingPerson.userAccount;
          if (!acct) {
            acct = await tx.userAccount.create({
              data: {
                personId: conflictingPerson.id,
                username,
                email: cleanEmail,
                phone: cleanPhone,
                passwordHash: placeholderHash,
                status: 'PendingActivation',
                mustChangePassword: false,
                createdByUserId: caller.userId,
              },
            });
          }

          await this.ensureUserRole(tx, acct.id, guardianRole.id, caller.userId);

          return { g, acct };
        });

        guardian = await this.prisma.guardian.findUnique({
          where: { id: provisioned.g.id },
          include: { person: { include: { userAccount: true } } },
        });
        userAccount = provisioned.acct;
      }
    }

    if (!guardian) {
      const placeholderHash = await argon2.hash(crypto.randomBytes(24).toString('hex'), {
        type: argon2.argon2id,
      });
      const username = await this.ensureUniqueUsername(cleanName);

      const created = await this.prisma.$transaction(async (tx) => {
        const person = await tx.person.create({
          data: {
            firstName,
            middleName,
            lastName,
            gender: 'Unspecified',
            primaryPhone: cleanPhone,
            primaryEmail: cleanEmail,
            addressJson: input.address ? { street: input.address.trim() } : Prisma.JsonNull,
          },
        });

        const g = await tx.guardian.create({
          data: {
            personId: person.id,
            occupation: input.occupation?.trim() || null,
            preferredChannel: input.preferredChannel || 'EMAIL',
            nationalId: input.nationalId?.trim() || null,
            address: input.address?.trim() || null,
            defaultRelationship: relationshipType,
          },
        });

        const acct = await tx.userAccount.create({
          data: {
            personId: person.id,
            username,
            email: cleanEmail,
            phone: cleanPhone,
            passwordHash: placeholderHash,
            status: 'PendingActivation',
            mustChangePassword: false,
            createdByUserId: caller.userId,
          },
        });

        await tx.userRole.create({
          data: {
            userId: acct.id,
            roleId: guardianRole.id,
            assignedByUserId: caller.userId,
          },
        });

        return { g, acct };
      });

      guardian = await this.prisma.guardian.findUnique({
        where: { id: created.g.id },
        include: { person: { include: { userAccount: true } } },
      });
      userAccount = created.acct;
    } else {
      // Ensure existing guardian has missing contact metadata & ACT-12 role
      const gUpdates: Record<string, any> = {};
      if (input.nationalId && !guardian.nationalId) gUpdates.nationalId = input.nationalId.trim();
      if (input.address && !guardian.address) gUpdates.address = input.address.trim();
      if (input.occupation && !guardian.occupation) gUpdates.occupation = input.occupation.trim();
      if (Object.keys(gUpdates).length > 0) {
        await this.prisma.guardian.update({ where: { id: guardian.id }, data: gUpdates });
      }
      if (!userAccount) {
        const placeholderHash = await argon2.hash(crypto.randomBytes(24).toString('hex'), {
          type: argon2.argon2id,
        });
        const username = await this.ensureUniqueUsername(
          this.formatPersonName(guardian.person) || cleanName,
        );
        userAccount = await this.prisma.userAccount.create({
          data: {
            personId: guardian.personId,
            username,
            email: cleanEmail,
            phone: cleanPhone,
            passwordHash: placeholderHash,
            status: 'PendingActivation',
            createdByUserId: caller.userId,
          },
        });
      }
      await this.ensureUserRole(this.prisma, userAccount.id, guardianRole.id, caller.userId);
    }

    if (!guardian || !userAccount) {
      throw Errors.internal('Failed to initialize guardian account.');
    }

    const existingLink = await this.prisma.parentStudentLink.findUnique({
      where: {
        ic_03_unique_guardian_student: {
          guardianId: guardian.id,
          studentId: student.id,
        },
      },
    });

    if (existingLink && existingLink.isActive && existingLink.verificationStatus !== 'Revoked') {
      throw Errors.conflict(
        `Guardian '${this.formatPersonName(guardian.person)}' is already linked to student ${student.studentCode} (${existingLink.verificationStatus}).`,
        'PARENT_LINK_ALREADY_EXISTS',
      );
    }

    const shouldVerify = Boolean(input.verifyImmediately);
    const nextStatus = shouldVerify ? 'Verified' : 'Pending';
    const effectiveDateVal = input.effectiveDate ? new Date(input.effectiveDate) : new Date();

    const link = await this.prisma.$transaction(async (tx) => {
      if (input.isPrimary) {
        await tx.parentStudentLink.updateMany({
          where: {
            studentId: student.id,
            ...(existingLink?.id ? { id: { not: existingLink.id } } : {}),
          },
          data: { isPrimary: false },
        });
      }

      const dataPayload = {
        relationshipType,
        verificationStatus: nextStatus,
        academicAccess: shouldVerify ? input.academicAccess ?? true : false,
        financialAccess: shouldVerify ? input.financialAccess ?? true : false,
        notificationAccess: shouldVerify ? input.notificationAccess ?? true : false,
        isPrimary: Boolean(input.isPrimary),
        isActive: true,
        effectiveDate: Number.isNaN(effectiveDateVal.getTime()) ? new Date() : effectiveDateVal,
        legalDocumentFileId: input.legalDocumentFileId || existingLink?.legalDocumentFileId || null,
        remarks: input.remarks?.trim() || null,
        rejectionReason: null,
        verifiedByUserId: shouldVerify ? caller.userId : null,
        verifiedAt: shouldVerify ? new Date() : null,
        deactivatedAt: null,
        deactivatedByUserId: null,
        deactivationReason: null,
      };

      const savedLink = existingLink
        ? await tx.parentStudentLink.update({
            where: { id: existingLink.id },
            data: dataPayload,
          })
        : await tx.parentStudentLink.create({
            data: {
              guardianId: guardian!.id,
              studentId: student.id,
              ...dataPayload,
            },
          });

      await tx.student.update({
        where: { id: student.id },
        data: { accountManagementMode: 'Guardian' },
      });

      const eventPayload: ParentLinkStatusChangedPayload = {
        aggregateId: savedLink.id,
        occurredAt: new Date().toISOString(),
        actorUserId: caller.userId,
        linkId: savedLink.id,
        guardianId: guardian!.id,
        studentId: student.id,
        previousStatus: existingLink?.verificationStatus || 'None',
        newStatus: nextStatus,
        academicAccess: savedLink.academicAccess,
        financialAccess: savedLink.financialAccess,
        notificationAccess: savedLink.notificationAccess,
        verifiedByUserId: caller.userId,
      };

      await this.outbox.emit(
        OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED,
        eventPayload,
        tx,
      );

      await this.audit.log(
        {
          entityType: 'ParentStudentLink',
          entityId: savedLink.id,
          action: existingLink ? 'REACTIVATE_LINK' : 'CREATE',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          afterState: {
            guardianId: guardian!.id,
            studentCode: student.studentCode,
            relationshipType,
            verificationStatus: nextStatus,
            isPrimary: savedLink.isPrimary,
            reusedExistingGuardian,
          },
        },
        tx,
      );

      return savedLink;
    });

    let emailDispatch: {
      sent: boolean;
      status: string;
      error?: string | null;
      toEmail?: string;
    } = {
      sent: false,
      status: userAccount.status === 'Active' ? 'ALREADY_ACTIVE' : 'NOT_ATTEMPTED',
      toEmail: cleanEmail,
    };

    if (userAccount.status === 'PendingActivation' || userAccount.status === 'Invited') {
      const sentRes = await this.dispatchGuardianActivationInvite({
        guardianId: guardian.id,
        userId: userAccount.id,
        username: userAccount.username,
        toEmail: userAccount.email || cleanEmail,
        fullName: this.formatPersonName(guardian.person) || cleanName,
        actorUserId: caller.userId,
        actorCode: caller.actorCode,
      });
      emailDispatch = {
        sent: sentRes.sent,
        status: sentRes.status,
        error: sentRes.error || null,
        toEmail: sentRes.toEmail,
      };
    } else if (userAccount.status === 'Active' && (userAccount.email || cleanEmail)) {
      const guardianEmail = (userAccount.email || cleanEmail).trim();
      const guardianName = this.formatPersonName(guardian.person) || cleanName;
      const sentRes = await this.mailer.sendMail({
        to: guardianEmail,
        subject: `Mafed Academy — Student Guardian Link Added (${student.studentCode})`,
        text: [
          `Hello ${guardianName},`,
          '',
          `You have been linked as a ${relationshipType} for student ${student.studentCode} on the Mafed Academy Parent Portal.`,
          `Link status: ${nextStatus}. Sign in to your Parent Portal with username ${userAccount.username}.`,
        ].join('\n'),
        html: `<p>Hello <strong>${guardianName}</strong>,</p><p>You have been linked as a <strong>${relationshipType}</strong> for student <code>${student.studentCode}</code> on the Mafed Academy Parent Portal (Status: <strong>${nextStatus}</strong>).</p>`,
        templateType: 'GUARDIAN_STUDENT_LINK_NOTICE',
        dedupeKey: `grd_link_${guardian.id}_${student.id}_${nextStatus}`,
      });
      emailDispatch = {
        sent: sentRes.sent,
        status: sentRes.status,
        error: sentRes.error || null,
        toEmail: guardianEmail,
      };
    }

    this.publishSync('GUARDIAN_LINKED', student.id);

    return {
      success: true,
      reusedExistingGuardian,
      guardian: {
        id: guardian.id,
        fullName: this.formatPersonName(guardian.person),
        email: guardian.person.primaryEmail || userAccount.email || '',
        phone: guardian.person.primaryPhone || '',
        username: userAccount.username,
        accountStatus: userAccount.status,
        nationalId: guardian.nationalId,
        address: guardian.address,
      },
      link,
      emailSent: emailDispatch.sent,
      emailStatus: emailDispatch.status,
      emailError: emailDispatch.error || null,
    };
  }

  async createStandaloneGuardian(
    body: {
      fullName: string;
      email: string;
      phone: string;
      nationalId?: string;
      address?: string;
      occupation?: string;
      preferredChannel?: 'SMS' | 'EMAIL' | 'PORTAL';
      relationshipType?: string;
      studentId?: string;
      studentCode?: string;
      isPrimary?: boolean;
      legalDocumentFileId?: string;
      verifyImmediately?: boolean;
    },
    caller: { userId: string; actorCode: string },
  ) {
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const cleanPhone = String(body.phone || '').trim();
    const { firstName, middleName, lastName, clean: cleanName } = this.splitFullName(body.fullName);

    if (!cleanName || cleanName.length < 2) {
      throw Errors.validation('Guardian full name is required.');
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw Errors.validation('Valid guardian email address is required.');
    }
    if (!cleanPhone || cleanPhone.length < 7) {
      throw Errors.validation('Guardian phone number is required.');
    }

    // If linking to a student simultaneously, delegate to unified provisionOrLinkGuardianForStudent
    if (body.studentId || body.studentCode) {
      const targetStudent = await this.prisma.student.findFirst({
        where: body.studentId
          ? { id: body.studentId }
          : { studentCode: body.studentCode?.trim() },
      });
      if (!targetStudent) {
        throw Errors.notFound('Selected student for linking was not found.');
      }
      return await this.provisionOrLinkGuardianForStudent(
        {
          studentId: targetStudent.id,
          studentCode: targetStudent.studentCode,
          fullName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          relationshipType: body.relationshipType || 'LegalGuardian',
          nationalId: body.nationalId,
          address: body.address,
          occupation: body.occupation,
          preferredChannel: body.preferredChannel,
          legalDocumentFileId: body.legalDocumentFileId,
          isPrimary: body.isPrimary,
          verifyImmediately: body.verifyImmediately,
        },
        caller,
      );
    }

    const existingGuardian = await this.prisma.guardian.findFirst({
      where: {
        OR: [
          { person: { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } } },
          { person: { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } } },
        ],
      },
      include: { person: { include: { userAccount: true } } },
    });
    if (existingGuardian) {
      throw Errors.conflict(
        `A guardian account already exists for '${cleanEmail}' (${this.formatPersonName(existingGuardian.person)}). Use Link Student to attach wards without duplicating accounts.`,
      );
    }

    const existingPerson = await this.prisma.person.findFirst({
      where: {
        OR: [
          { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } },
          { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } },
        ],
      },
      include: { student: true, userAccount: true },
    });
    if (existingPerson?.student) {
      throw Errors.conflict(
        `Email '${cleanEmail}' is already assigned to a student account.`,
      );
    }

    const guardianRole = await this.prisma.role.findUnique({ where: { code: ActorCode.ACT_12 } });
    if (!guardianRole) throw Errors.notFound('Guardian role ACT-12 missing.');

    const username = await this.ensureUniqueUsername(cleanName);
    const placeholderHash = await argon2.hash(crypto.randomBytes(24).toString('hex'), {
      type: argon2.argon2id,
    });
    const defaultRel = this.normalizeRelationship(body.relationshipType || 'LegalGuardian');

    const created = await this.prisma.$transaction(async (tx) => {
      const person = existingPerson
        ? await tx.person.update({
            where: { id: existingPerson.id },
            data: {
              primaryPhone: existingPerson.primaryPhone || cleanPhone,
              primaryEmail: existingPerson.primaryEmail || cleanEmail,
            },
          })
        : await tx.person.create({
            data: {
              firstName,
              middleName,
              lastName,
              gender: 'Unspecified',
              primaryPhone: cleanPhone,
              primaryEmail: cleanEmail,
              addressJson: body.address ? { street: body.address.trim() } : Prisma.JsonNull,
            },
          });

      const guardian = await tx.guardian.create({
        data: {
          personId: person.id,
          occupation: body.occupation?.trim() || null,
          preferredChannel: body.preferredChannel || 'EMAIL',
          nationalId: body.nationalId?.trim() || null,
          address: body.address?.trim() || null,
          defaultRelationship: defaultRel,
        },
      });

      const account = existingPerson?.userAccount
        ? existingPerson.userAccount
        : await tx.userAccount.create({
            data: {
              personId: person.id,
              username,
              email: cleanEmail,
              phone: cleanPhone,
              passwordHash: placeholderHash,
              status: 'PendingActivation',
              createdByUserId: caller.userId,
            },
          });

      await this.ensureUserRole(tx, account.id, guardianRole.id, caller.userId);

      await this.audit.log(
        {
          entityType: 'Guardian',
          entityId: guardian.id,
          action: 'CREATE',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          afterState: {
            fullName: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            username: account.username,
          },
        },
        tx,
      );

      return { person, guardian, account };
    });

    const mail = await this.dispatchGuardianActivationInvite({
      guardianId: created.guardian.id,
      userId: created.account.id,
      username: created.account.username,
      toEmail: cleanEmail,
      fullName: cleanName,
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
    });

    this.publishSync('GUARDIAN_CREATED');

    return {
      success: true,
      guardian: {
        id: created.guardian.id,
        fullName: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        nationalId: created.guardian.nationalId,
        address: created.guardian.address,
        occupation: created.guardian.occupation,
        preferredChannel: created.guardian.preferredChannel,
        defaultRelationship: created.guardian.defaultRelationship,
        username: created.account.username,
        accountStatus: created.account.status,
      },
      emailSent: mail.sent,
      emailStatus: mail.status,
      emailError: mail.error || null,
    };
  }

  async updateGuardian(
    guardianId: string,
    body: {
      fullName?: string;
      email?: string;
      phone?: string;
      nationalId?: string;
      address?: string;
      occupation?: string;
      preferredChannel?: string;
      defaultRelationship?: string;
      notes?: string;
    },
    caller: { userId: string; actorCode: string },
  ) {
    const guardian = await this.prisma.guardian.findUnique({
      where: { id: guardianId },
      include: { person: { include: { userAccount: true } } },
    });
    if (!guardian) throw Errors.notFound('Guardian record not found.');

    const cleanEmail = body.email ? body.email.trim().toLowerCase() : undefined;
    const cleanPhone = body.phone ? body.phone.trim() : undefined;

    if (cleanEmail && !cleanEmail.includes('@')) {
      throw Errors.validation('Please provide a valid email address.');
    }

    if (cleanEmail && cleanEmail !== guardian.person.primaryEmail?.toLowerCase()) {
      const dup = await this.prisma.person.findFirst({
        where: {
          id: { not: guardian.personId },
          OR: [
            { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } },
            { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } },
          ],
        },
      });
      if (dup) {
        throw Errors.conflict(`Email '${cleanEmail}' is already assigned to another person.`);
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const nameParts = body.fullName ? this.splitFullName(body.fullName) : null;
      await tx.person.update({
        where: { id: guardian.personId },
        data: {
          ...(nameParts
            ? {
                firstName: nameParts.firstName,
                middleName: nameParts.middleName,
                lastName: nameParts.lastName,
              }
            : {}),
          ...(cleanEmail ? { primaryEmail: cleanEmail } : {}),
          ...(cleanPhone ? { primaryPhone: cleanPhone } : {}),
          ...(body.address !== undefined
            ? { addressJson: body.address ? { street: body.address.trim() } : Prisma.JsonNull }
            : {}),
        },
      });

      if (guardian.person.userAccount && (cleanEmail || cleanPhone)) {
        await tx.userAccount.update({
          where: { id: guardian.person.userAccount.id },
          data: {
            ...(cleanEmail ? { email: cleanEmail } : {}),
            ...(cleanPhone ? { phone: cleanPhone } : {}),
          },
        });
      }

      const g = await tx.guardian.update({
        where: { id: guardianId },
        data: {
          ...(body.nationalId !== undefined ? { nationalId: body.nationalId?.trim() || null } : {}),
          ...(body.address !== undefined ? { address: body.address?.trim() || null } : {}),
          ...(body.occupation !== undefined ? { occupation: body.occupation?.trim() || null } : {}),
          ...(body.preferredChannel !== undefined ? { preferredChannel: body.preferredChannel } : {}),
          ...(body.defaultRelationship !== undefined
            ? { defaultRelationship: this.normalizeRelationship(body.defaultRelationship) }
            : {}),
          ...(body.notes !== undefined ? { notes: body.notes?.trim() || null } : {}),
        },
        include: { person: { include: { userAccount: true } } },
      });

      await this.audit.log(
        {
          entityType: 'Guardian',
          entityId: guardianId,
          action: 'UPDATE',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          afterState: { email: cleanEmail, phone: cleanPhone, nationalId: g.nationalId },
        },
        tx,
      );

      return g;
    });

    this.publishSync('GUARDIAN_UPDATED');
    return {
      success: true,
      guardian: {
        id: updated.id,
        fullName: this.formatPersonName(updated.person),
        email: updated.person.primaryEmail || updated.person.userAccount?.email || '',
        phone: updated.person.primaryPhone || '',
        nationalId: updated.nationalId,
        address: updated.address,
        occupation: updated.occupation,
        preferredChannel: updated.preferredChannel,
        defaultRelationship: updated.defaultRelationship,
        notes: updated.notes,
        username: updated.person.userAccount?.username || '',
        accountStatus: updated.person.userAccount?.status || 'Unknown',
      },
    };
  }

  async resendGuardianActivation(
    guardianId: string,
    caller: { userId: string; actorCode: string },
  ) {
    const guardian = await this.prisma.guardian.findUnique({
      where: { id: guardianId },
      include: { person: { include: { userAccount: true } } },
    });
    if (!guardian) throw Errors.notFound('Guardian record not found.');

    let account = guardian.person.userAccount;
    const toEmail = (account?.email || guardian.person.primaryEmail || '').trim().toLowerCase();
    if (!toEmail || !toEmail.includes('@')) {
      throw Errors.validation('Guardian has no valid email address on record. Update guardian email first.');
    }

    const fullName = this.formatPersonName(guardian.person) || 'Guardian';
    if (!account) {
      const guardianRole = await this.prisma.role.findUnique({ where: { code: ActorCode.ACT_12 } });
      if (!guardianRole) throw Errors.notFound('Guardian role ACT-12 missing.');
      const username = await this.ensureUniqueUsername(fullName);
      const placeholderHash = await argon2.hash(crypto.randomBytes(24).toString('hex'), {
        type: argon2.argon2id,
      });
      account = await this.prisma.userAccount.create({
        data: {
          personId: guardian.personId,
          username,
          email: toEmail,
          phone: guardian.person.primaryPhone || null,
          passwordHash: placeholderHash,
          status: 'PendingActivation',
          createdByUserId: caller.userId,
        },
      });
      await this.prisma.userRole.create({
        data: { userId: account.id, roleId: guardianRole.id, assignedByUserId: caller.userId },
      });
    }

    const res = await this.dispatchGuardianActivationInvite({
      guardianId: guardian.id,
      userId: account.id,
      username: account.username,
      toEmail,
      fullName,
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
    });

    this.publishSync('GUARDIAN_EMAIL_DISPATCHED');

    return {
      success: true,
      guardianId: guardian.id,
      toEmail,
      username: account.username,
      emailSent: res.sent,
      emailStatus: res.status,
      emailError: res.error || null,
      expiresAt: res.expiresAt,
    };
  }

  async linkExistingGuardianToStudent(
    body: {
      guardianId?: string;
      studentId?: string;
      studentCode?: string;
      relationshipType: string;
      effectiveDate?: string;
      isPrimary?: boolean;
      legalDocumentFileId?: string;
      remarks?: string;
      verifyImmediately?: boolean;
      academicAccess?: boolean;
      financialAccess?: boolean;
      notificationAccess?: boolean;
      guardian?: {
        fullName: string;
        email: string;
        phone: string;
        nationalId?: string;
        address?: string;
        occupation?: string;
      };
    },
    caller: { userId: string; actorCode: string },
  ) {
    const student = await this.prisma.student.findFirst({
      where: body.studentId
        ? { id: body.studentId }
        : body.studentCode
        ? { studentCode: body.studentCode.trim() }
        : { id: '00000000-0000-0000-0000-000000000000' },
    });
    if (!student) throw Errors.notFound('Target student not found.');

    if (body.guardianId) {
      const existing = await this.prisma.guardian.findUnique({
        where: { id: body.guardianId },
        include: { person: { include: { userAccount: true } } },
      });
      if (!existing) throw Errors.notFound('Selected guardian not found.');

      return await this.provisionOrLinkGuardianForStudent(
        {
          guardianId: existing.id,
          studentId: student.id,
          studentCode: student.studentCode,
          fullName: this.formatPersonName(existing.person) || body.guardian?.fullName || 'Guardian',
          email:
            existing.person.userAccount?.email ||
            existing.person.primaryEmail ||
            body.guardian?.email ||
            '',
          phone: existing.person.primaryPhone || body.guardian?.phone || '+251900000000',
          relationshipType: body.relationshipType || existing.defaultRelationship || 'LegalGuardian',
          nationalId: body.guardian?.nationalId || existing.nationalId || undefined,
          address: body.guardian?.address || existing.address || undefined,
          legalDocumentFileId: body.legalDocumentFileId,
          isPrimary: body.isPrimary,
          effectiveDate: body.effectiveDate,
          remarks: body.remarks,
          verifyImmediately: body.verifyImmediately,
          academicAccess: body.academicAccess,
          financialAccess: body.financialAccess,
          notificationAccess: body.notificationAccess,
        },
        caller,
      );
    }

    if (!body.guardian) {
      throw Errors.validation('Either guardianId or guardian details must be supplied.');
    }

    return await this.provisionOrLinkGuardianForStudent(
      {
        studentId: student.id,
        studentCode: student.studentCode,
        fullName: body.guardian.fullName,
        email: body.guardian.email,
        phone: body.guardian.phone,
        relationshipType: body.relationshipType,
        nationalId: body.guardian.nationalId,
        address: body.guardian.address,
        occupation: body.guardian.occupation,
        legalDocumentFileId: body.legalDocumentFileId,
        isPrimary: body.isPrimary,
        effectiveDate: body.effectiveDate,
        remarks: body.remarks,
        verifyImmediately: body.verifyImmediately,
        academicAccess: body.academicAccess,
        financialAccess: body.financialAccess,
        notificationAccess: body.notificationAccess,
      },
      caller,
    );
  }

  async updateLinkDetails(
    linkId: string,
    body: {
      relationshipType?: string;
      isPrimary?: boolean;
      effectiveDate?: string | null;
      remarks?: string | null;
      legalDocumentFileId?: string | null;
      academicAccess?: boolean;
      financialAccess?: boolean;
      notificationAccess?: boolean;
    },
    caller: { userId: string; actorCode: string },
  ) {
    const link = await this.prisma.parentStudentLink.findUnique({ where: { id: linkId } });
    if (!link) throw Errors.notFound('Guardian-student link not found.');

    const updated = await this.prisma.$transaction(async (tx) => {
      if (body.isPrimary === true) {
        await tx.parentStudentLink.updateMany({
          where: { studentId: link.studentId, id: { not: linkId } },
          data: { isPrimary: false },
        });
      }

      const isVerified = link.verificationStatus === 'Verified';
      const next = await tx.parentStudentLink.update({
        where: { id: linkId },
        data: {
          ...(body.relationshipType !== undefined
            ? { relationshipType: this.normalizeRelationship(body.relationshipType) }
            : {}),
          ...(body.isPrimary !== undefined ? { isPrimary: body.isPrimary } : {}),
          ...(body.effectiveDate !== undefined
            ? { effectiveDate: body.effectiveDate ? new Date(body.effectiveDate) : null }
            : {}),
          ...(body.remarks !== undefined ? { remarks: body.remarks } : {}),
          ...(body.legalDocumentFileId !== undefined
            ? { legalDocumentFileId: body.legalDocumentFileId }
            : {}),
          ...(isVerified
            ? {
                ...(body.academicAccess !== undefined ? { academicAccess: body.academicAccess } : {}),
                ...(body.financialAccess !== undefined ? { financialAccess: body.financialAccess } : {}),
                ...(body.notificationAccess !== undefined
                  ? { notificationAccess: body.notificationAccess }
                  : {}),
              }
            : {
                academicAccess: false,
                financialAccess: false,
                notificationAccess: false,
              }),
        },
      });

      await this.audit.log(
        {
          entityType: 'ParentStudentLink',
          entityId: linkId,
          action: 'UPDATE',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          afterState: body as Record<string, any>,
        },
        tx,
      );

      return next;
    });

    this.publishSync('GUARDIAN_LINK_UPDATED', link.studentId);
    return { success: true, link: updated };
  }

  async decideLinkVerification(
    linkId: string,
    body: {
      decision: 'Verified' | 'Rejected' | 'MoreDocumentsRequested' | 'Revoked';
      academicAccess?: boolean;
      financialAccess?: boolean;
      notificationAccess?: boolean;
      isPrimary?: boolean;
      remarks?: string;
      rejectionReason?: string;
    },
    caller: { userId: string; actorCode: string },
  ) {
    const link = await this.prisma.parentStudentLink.findUnique({ where: { id: linkId } });
    if (!link) throw Errors.notFound('Guardian link request not found.');

    const reasonText = (body.rejectionReason || body.remarks || '').trim();
    if (
      (body.decision === 'Rejected' ||
        body.decision === 'MoreDocumentsRequested' ||
        body.decision === 'Revoked') &&
      reasonText.length < 5
    ) {
      throw Errors.validation('Please provide officer remarks or reason (minimum 5 characters).');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const isVerified = body.decision === 'Verified';
      const isRevoked = body.decision === 'Revoked';

      if (isVerified && body.isPrimary === true) {
        await tx.parentStudentLink.updateMany({
          where: { studentId: link.studentId, id: { not: linkId } },
          data: { isPrimary: false },
        });
      }

      const next = await tx.parentStudentLink.update({
        where: { id: linkId },
        data: {
          verificationStatus: body.decision,
          isActive: !isRevoked,
          academicAccess: isVerified ? body.academicAccess ?? true : false,
          financialAccess: isVerified ? body.financialAccess ?? true : false,
          notificationAccess: isVerified ? body.notificationAccess ?? true : false,
          ...(body.isPrimary !== undefined ? { isPrimary: body.isPrimary } : {}),
          verifiedByUserId: caller.userId,
          verifiedAt: new Date(),
          remarks: body.remarks?.trim() || link.remarks,
          rejectionReason:
            body.decision === 'Rejected' ||
            body.decision === 'MoreDocumentsRequested' ||
            body.decision === 'Revoked'
              ? reasonText
              : null,
          ...(isRevoked
            ? {
                deactivatedAt: new Date(),
                deactivatedByUserId: caller.userId,
                deactivationReason: reasonText,
              }
            : {}),
        },
      });

      const payload: ParentLinkStatusChangedPayload = {
        aggregateId: linkId,
        occurredAt: new Date().toISOString(),
        actorUserId: caller.userId,
        linkId,
        guardianId: link.guardianId,
        studentId: link.studentId,
        previousStatus: link.verificationStatus,
        newStatus: body.decision,
        academicAccess: next.academicAccess,
        financialAccess: next.financialAccess,
        notificationAccess: next.notificationAccess,
        verifiedByUserId: caller.userId,
      };

      await this.outbox.emit(OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED, payload, tx);

      await this.audit.log(
        {
          entityType: 'ParentStudentLink',
          entityId: linkId,
          action:
            body.decision === 'Verified'
              ? 'APPROVE'
              : body.decision === 'Revoked'
              ? 'REVOKE'
              : 'REJECT',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          beforeState: { verificationStatus: link.verificationStatus },
          afterState: {
            verificationStatus: body.decision,
            remarks: reasonText || null,
            academicAccess: next.academicAccess,
            financialAccess: next.financialAccess,
            notificationAccess: next.notificationAccess,
          },
        },
        tx,
      );

      return next;
    });

    this.publishSync('GUARDIAN_LINK_VERIFIED', link.studentId);
    return { success: true, link: updated };
  }

  async deactivateLink(
    linkId: string,
    reason: string | undefined,
    caller: { userId: string; actorCode: string },
  ) {
    const cleanReason = String(reason || 'Unlinked by Registrar Office').trim();
    return await this.decideLinkVerification(
      linkId,
      { decision: 'Revoked', remarks: cleanReason, rejectionReason: cleanReason },
      caller,
    );
  }

  async listRegistrarGuardiansAndLinks(query?: { q?: string; status?: string }) {
    const q = String(query?.q || '').trim().toLowerCase();

    const [guardians, links, grades, sections, years, users, emailAudits] = await runWithConcurrency([
      () => this.prisma.guardian.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          person: {
            include: {
              userAccount: {
                select: {
                  id: true,
                  username: true,
                  email: true,
                  status: true,
                  activatedAt: true,
                  lastLoginAt: true,
                },
              },
            },
          },
          parentStudentLinks: {
            orderBy: { createdAt: 'desc' },
            include: {
              student: {
                include: {
                  person: true,
                  enrollments: { orderBy: { enrolledAt: 'desc' }, take: 2 },
                },
              },
            },
          },
        },
      }),
      () => this.prisma.parentStudentLink.findMany({
        orderBy: [{ createdAt: 'desc' }],
        include: {
          guardian: {
            include: {
              person: {
                include: {
                  userAccount: { select: { id: true, username: true, email: true, status: true } },
                },
              },
            },
          },
          student: {
            include: {
              person: true,
              enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 },
            },
          },
        },
      }),
      () => this.prisma.grade.findMany(),
      () => this.prisma.section.findMany(),
      () => this.prisma.academicYear.findMany(),
      () => this.prisma.userAccount.findMany({
        where: { userRoles: { some: { role: { code: { in: ['ACT-01', 'ACT-02', 'ACT-03', 'ACT-04'] } } } } },
        include: { person: true },
      }),
      () => this.prisma.auditLog.findMany({
        where: { action: 'GUARDIAN_ACTIVATION_EMAIL' },
        orderBy: { createdAt: 'desc' },
        take: 250,
      }),
    ], 3);

    const fileIds = Array.from(
      new Set(links.map((l) => l.legalDocumentFileId).filter((v): v is string => Boolean(v))),
    );
    const files = fileIds.length
      ? await this.prisma.documentFile.findMany({ where: { id: { in: fileIds } } })
      : [];
    const fileMap = new Map(files.map((f) => [f.id, f]));

    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const yearMap = new Map(years.map((y) => [y.id, y]));
    const userMap = new Map(users.map((u) => [u.id, this.formatPersonName(u.person) || u.username]));

    const latestEmailMap = new Map<string, Record<string, any>>();
    for (const log of emailAudits) {
      if (log.targetId && !latestEmailMap.has(log.targetId)) {
        latestEmailMap.set(log.targetId, {
          ...((log.afterRedacted as Record<string, any> | null) ?? {}),
          dispatchedAt: log.createdAt,
        });
      }
    }

    const mappedLinks = links
      .map((l) => {
        const latestEnr = l.student.enrollments[0];
        const gradeName = latestEnr ? gradeMap.get(latestEnr.gradeId)?.name || 'Enrolled' : 'Unassigned';
        const sectionName =
          latestEnr?.sectionId ? sectionMap.get(latestEnr.sectionId)?.name || null : null;
        const yearName = latestEnr ? yearMap.get(latestEnr.academicYearId)?.name || '' : '';
        const docFile = l.legalDocumentFileId ? fileMap.get(l.legalDocumentFileId) || null : null;

        return {
          id: l.id,
          guardianId: l.guardianId,
          guardianName: this.formatPersonName(l.guardian.person),
          guardianEmail:
            l.guardian.person.userAccount?.email || l.guardian.person.primaryEmail || '',
          guardianPhone: l.guardian.person.primaryPhone || '',
          guardianNationalId: l.guardian.nationalId || null,
          guardianAddress: l.guardian.address || null,
          guardianAccountStatus: l.guardian.person.userAccount?.status || 'Unknown',
          guardianUsername: l.guardian.person.userAccount?.username || '',
          studentId: l.studentId,
          studentCode: l.student.studentCode,
          studentName: this.formatPersonName(l.student.person),
          grade: gradeName,
          section: sectionName,
          academicYear: yearName,
          relationshipType: l.relationshipType,
          verificationStatus: l.verificationStatus,
          isPrimary: l.isPrimary,
          isActive: l.isActive,
          academicAccess: l.academicAccess,
          financialAccess: l.financialAccess,
          notificationAccess: l.notificationAccess,
          effectiveDate: l.effectiveDate,
          remarks: l.remarks,
          rejectionReason: l.rejectionReason,
          legalDocumentFileId: l.legalDocumentFileId,
          legalDocument: docFile
            ? {
                id: docFile.id,
                documentFileId: docFile.id,
                fileName: docFile.originalFilename,
                mimeType: docFile.mimeType,
                viewUrl: `/api/v1/files/${docFile.id}/view`,
                downloadUrl: `/api/v1/files/${docFile.id}/download`,
              }
            : null,
          verifiedByUserId: l.verifiedByUserId,
          verifiedByName: l.verifiedByUserId ? userMap.get(l.verifiedByUserId) || 'Registrar' : null,
          verifiedAt: l.verifiedAt,
          deactivatedAt: l.deactivatedAt,
          deactivationReason: l.deactivationReason,
          createdAt: l.createdAt,
        };
      })
      .filter((row) => {
        if (query?.status && query.status !== 'ALL' && row.verificationStatus !== query.status) {
          return false;
        }
        if (!q) return true;
        return (
          row.guardianName.toLowerCase().includes(q) ||
          row.guardianEmail.toLowerCase().includes(q) ||
          row.guardianPhone.toLowerCase().includes(q) ||
          (row.guardianNationalId || '').toLowerCase().includes(q) ||
          row.studentName.toLowerCase().includes(q) ||
          row.studentCode.toLowerCase().includes(q)
        );
      });

    const mappedGuardians = guardians
      .map((g) => {
        const mailMeta = latestEmailMap.get(g.id) || null;
        return {
          id: g.id,
          personId: g.personId,
          fullName: this.formatPersonName(g.person),
          email: g.person.userAccount?.email || g.person.primaryEmail || '',
          phone: g.person.primaryPhone || '',
          nationalId: g.nationalId,
          address: g.address,
          occupation: g.occupation,
          preferredChannel: g.preferredChannel,
          defaultRelationship: g.defaultRelationship,
          notes: g.notes,
          username: g.person.userAccount?.username || '',
          accountStatus: g.person.userAccount?.status || 'Unknown',
          activatedAt: g.person.userAccount?.activatedAt || null,
          lastLoginAt: g.person.userAccount?.lastLoginAt || null,
          lastEmailDispatch: mailMeta,
          linkedStudentsCount: g.parentStudentLinks.filter((l) => l.isActive).length,
          links: g.parentStudentLinks.map((l) => {
            const enr = l.student.enrollments[0];
            return {
              linkId: l.id,
              studentId: l.studentId,
              studentCode: l.student.studentCode,
              studentName: this.formatPersonName(l.student.person),
              grade: enr ? gradeMap.get(enr.gradeId)?.name || 'Enrolled' : 'Unassigned',
              relationshipType: l.relationshipType,
              verificationStatus: l.verificationStatus,
              isPrimary: l.isPrimary,
              isActive: l.isActive,
            };
          }),
        };
      })
      .filter((g) => {
        if (!q) return true;
        return (
          g.fullName.toLowerCase().includes(q) ||
          g.email.toLowerCase().includes(q) ||
          g.phone.toLowerCase().includes(q) ||
          (g.nationalId || '').toLowerCase().includes(q) ||
          g.username.toLowerCase().includes(q) ||
          g.links.some(
            (l) =>
              l.studentCode.toLowerCase().includes(q) ||
              l.studentName.toLowerCase().includes(q),
          )
        );
      });

    const pendingLinks = mappedLinks.filter(
      (l) => l.isActive && (l.verificationStatus === 'Pending' || l.verificationStatus === 'MoreDocumentsRequested'),
    );
    const historyLinks = mappedLinks.filter(
      (l) => l.verificationStatus !== 'Pending',
    );

    return {
      success: true,
      stats: {
        totalGuardians: guardians.length,
        pendingCount: links.filter(
          (l) => l.isActive && (l.verificationStatus === 'Pending' || l.verificationStatus === 'MoreDocumentsRequested'),
        ).length,
        verifiedCount: links.filter((l) => l.isActive && l.verificationStatus === 'Verified').length,
        rejectedCount: links.filter((l) => l.verificationStatus === 'Rejected').length,
        revokedCount: links.filter((l) => l.verificationStatus === 'Revoked' || !l.isActive).length,
      },
      pendingLinks,
      historyLinks,
      allLinks: mappedLinks,
      guardians: mappedGuardians,
    };
  }

  async getGuardianPortalPayload(session: SmisSession, requestedStudentId?: string) {
    let guardian = await this.prisma.guardian.findUnique({
      where: { personId: session.personId },
      include: {
        person: {
          include: {
            userAccount: {
              select: {
                id: true,
                username: true,
                email: true,
                status: true,
                mustChangePassword: true,
                activatedAt: true,
              },
            },
          },
        },
        parentStudentLinks: {
          where: { isActive: true },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          include: {
            student: {
              include: {
                person: {
                  include: {
                    userAccount: { select: { username: true, email: true, status: true } },
                  },
                },
                enrollments: { orderBy: { enrolledAt: 'desc' } },
              },
            },
          },
        },
      },
    });

    if (!guardian) {
      guardian = await this.prisma.guardian.create({
        data: { personId: session.personId, preferredChannel: 'EMAIL' },
        include: {
          person: {
            include: {
              userAccount: {
                select: {
                  id: true,
                  username: true,
                  email: true,
                  status: true,
                  mustChangePassword: true,
                  activatedAt: true,
                },
              },
            },
          },
          parentStudentLinks: {
            where: { isActive: true },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            include: {
              student: {
                include: {
                  person: {
                    include: {
                      userAccount: { select: { username: true, email: true, status: true } },
                    },
                  },
                  enrollments: { orderBy: { enrolledAt: 'desc' } },
                },
              },
            },
          },
        },
      });
    }

    const [years, grades, sections, streams, announcements] = await runWithConcurrency([
      () => this.prisma.academicYear.findMany(),
      () => this.prisma.grade.findMany(),
      () => this.prisma.section.findMany(),
      () => this.prisma.stream.findMany(),
      () => this.prisma.announcement.findMany({
        where: { status: 'Published' },
        orderBy: { publishedAt: 'desc' },
        take: 15,
      }),
    ], 3);

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const streamMap = new Map(streams.map((st) => [st.id, st]));

    const verifiedStudentIds = guardian.parentStudentLinks
      .filter((l) => l.verificationStatus === 'Verified')
      .map((l) => l.studentId);

    const [docRequests, guardianAuditActions] = await Promise.all([
      verifiedStudentIds.length
        ? this.prisma.documentRequest.findMany({
            where: { studentId: { in: verifiedStudentIds } },
            orderBy: { createdAt: 'desc' },
            take: 30,
          })
        : Promise.resolve([]),
      this.prisma.auditLog.findMany({
        where: {
          actorUserId: session.userId,
          action: { in: ['GUARDIAN_ABSENCE_NOTE', 'GUARDIAN_INQUIRY', 'GUARDIAN_PAYMENT_SLIP'] },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    const wards: any[] = [];
    for (const link of guardian.parentStudentLinks) {
      const st = link.student;
      const activeEnr =
        st.enrollments.find((e) => e.status === 'Active') || st.enrollments[0] || null;
      const ay = activeEnr ? yearMap.get(activeEnr.academicYearId) : null;
      const gradeObj = activeEnr ? gradeMap.get(activeEnr.gradeId) : null;
      const sectionObj = activeEnr?.sectionId ? sectionMap.get(activeEnr.sectionId) : null;
      const streamObj = activeEnr?.streamId ? streamMap.get(activeEnr.streamId) : null;

      const isVerified = link.verificationStatus === 'Verified' && link.isActive;
      const canViewAcademic = isVerified && link.academicAccess;
      const canViewFinance = isVerified && link.financialAccess;
      const canViewNotifications = isVerified && link.notificationAccess;

      // Strictly withhold confidential academic & financial records if unverified (IC-04)
      let academicHistory: any[] = [];
      let enrolledSubjects: any[] = [];
      let attendance: any[] = [];
      let digitalIdCard: any = null;
      let invoices: any[] = [];
      let payments: any[] = [];
      let enrollmentsList: any[] = [];

      if (canViewAcademic) {
        const enrIds = st.enrollments.map((e) => e.id);
        const [historyRes, courseRegs, attRows, idCards] = await runWithConcurrency([
          () => this.academicRecords
            ? this.academicRecords.getStudentAcademicHistory(st.id, session).catch(() => null)
            : Promise.resolve(null),
          () => activeEnr
            ? this.prisma.studentCourseRegistration.findMany({
                // Current academic-year courses only; prior years stay in academic history.
                where: { studentEnrollmentId: activeEnr.id },
                include: { subject: { include: { department: true } } },
                orderBy: [{ semester: 'asc' }, { subject: { name: 'asc' } }],
              })
            : Promise.resolve([]),
          () => enrIds.length
            ? this.prisma.attendanceRecord.findMany({
                where: { studentEnrollmentId: { in: enrIds } },
                orderBy: { attendanceDate: 'desc' },
                take: 60,
              })
            : Promise.resolve([]),
          () => enrIds.length
            ? this.prisma.digitalIdCard.findMany({
                where: { studentEnrollmentId: { in: enrIds }, status: 'Active' },
                orderBy: { issuedAt: 'desc' },
                take: 1,
              })
            : Promise.resolve([]),
        ], 2);

        academicHistory = historyRes?.groupedYears || [];
        enrolledSubjects = courseRegs.map((cr) => ({
          id: cr.id,
          subjectId: cr.subjectId,
          code: cr.subject.code,
          name: cr.subject.name,
          departmentName: cr.subject.department?.name || 'General',
          semester: cr.semester,
          maxMarks: Number(cr.maxMarks || 100),
          status: cr.status,
        }));
        attendance = attRows.map((a) => ({
          id: a.id,
          attendanceDate: a.attendanceDate.toISOString().slice(0, 10),
          periodNo: a.periodNo ?? 1,
          status: a.status,
        }));
        digitalIdCard = idCards[0] || null;
        enrollmentsList = st.enrollments.map((e) => ({
          id: e.id,
          academicYearId: e.academicYearId,
          academicYear: yearMap.get(e.academicYearId)?.name || '',
          gradeName: gradeMap.get(e.gradeId)?.name || '',
          sectionName: e.sectionId ? sectionMap.get(e.sectionId)?.name || null : null,
          streamName: e.streamId ? streamMap.get(e.streamId)?.name || null : null,
          status: e.status,
        }));
      }

      if (canViewFinance) {
        const enrIds = st.enrollments.map((e) => e.id);
        const [invRows, payRows] = await Promise.all([
          enrIds.length
            ? this.prisma.invoice.findMany({
                where: { studentEnrollmentId: { in: enrIds } },
                orderBy: { issuedAt: 'desc' },
              })
            : Promise.resolve([]),
          this.prisma.payment.findMany({
            where: { studentId: st.id },
            include: { receipt: true },
            orderBy: { createdAt: 'desc' },
          }),
        ]);
        invoices = invRows.map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          totalAmountEtb: Number(inv.totalAmountEtb),
          status: inv.status,
          issuedAt: inv.issuedAt,
        }));
        payments = payRows.map((p) => ({
          id: p.id,
          amount: Number(p.amount),
          provider: p.provider,
          providerReference: p.providerReference,
          status: p.status,
          receiptNumber: p.receipt?.receiptNumber || null,
          createdAt: p.createdAt,
        }));
      }

      const totalInvoicedEtb = invoices.reduce((sum, i) => sum + Number(i.totalAmountEtb || 0), 0);
      const totalPaidEtb = payments
        .filter((p) => ['Verified', 'Completed', 'Settled', 'Paid'].includes(p.status))
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);

      const latestYear = academicHistory[0] || null;
      const cumulativeAverage =
        latestYear?.annual?.average ??
        latestYear?.semester2?.average ??
        latestYear?.semester1?.average ??
        null;
      const cohortRankLabel = latestYear?.annual?.annualRank
        ? `Annual Rank #${latestYear.annual.annualRank} / ${latestYear.annual.cohortSize}`
        : latestYear?.semester2?.rank
        ? `Sem 2 Rank #${latestYear.semester2.rank} / ${latestYear.semester2.cohortSize}`
        : latestYear?.semester1?.rank
        ? `Sem 1 Rank #${latestYear.semester1.rank} / ${latestYear.semester1.cohortSize}`
        : 'Awaiting Cohort Ranking';

      const presentCount = attendance.filter((a) => a.status === 'Present').length;
      const attendancePct =
        attendance.length > 0 ? Math.round((presentCount / attendance.length) * 1000) / 10 : 0;

      wards.push({
        linkId: link.id,
        studentId: st.id,
        studentCode: st.studentCode,
        fullName: this.formatPersonName(st.person),
        firstName: st.person.firstName,
        lastName: st.person.lastName,
        gender: st.person.gender,
        lifecycleStatus: st.currentLifecycleStatus,
        relationshipType: link.relationshipType,
        isPrimary: link.isPrimary,
        verificationStatus: link.verificationStatus,
        academicAccess: canViewAcademic,
        financialAccess: canViewFinance,
        notificationAccess: canViewNotifications,
        accessRestricted: !isVerified,
        remarks: link.remarks,
        rejectionReason: link.rejectionReason,
        legalDocumentFileId: link.legalDocumentFileId,
        academicYear: ay?.name || ay?.code || '',
        grade: gradeObj?.name || 'Enrolled',
        section: sectionObj?.name || 'Pending Placement',
        stream: streamObj?.name || 'General Curriculum',
        enrollments: enrollmentsList,
        enrolledSubjects,
        academicHistory,
        digitalIdCard,
        cumulativeAverage,
        cohortRankLabel,
        attendance,
        attendanceSummary: {
          total: attendance.length,
          present: presentCount,
          late: attendance.filter((a) => a.status === 'Late').length,
          absent: attendance.filter((a) => a.status === 'Absent').length,
          excused: attendance.filter((a) => a.status === 'Excused').length,
          rate: attendancePct,
        },
        finance: {
          invoices,
          payments,
          totalInvoicedEtb,
          totalPaidEtb,
          outstandingBalanceEtb: Math.max(0, totalInvoicedEtb - totalPaidEtb),
        },
      });
    }

    const cleanRequested = requestedStudentId?.trim();
    const matchedWard = cleanRequested
      ? wards.find((w) => w.studentId === cleanRequested || w.studentCode === cleanRequested)
      : null;
    if (cleanRequested && !matchedWard) {
      throw Errors.notFound('Requested resource not found.');
    }

    const activeWard =
      matchedWard ||
      wards.find((w) => w.isPrimary && w.verificationStatus === 'Verified') ||
      wards.find((w) => w.verificationStatus === 'Verified') ||
      wards[0] ||
      null;

    const notifications = wards.map((w) => ({
      id: `link-${w.linkId}`,
      title:
        w.verificationStatus === 'Verified'
          ? `Verified Guardian Access — ${w.fullName}`
          : `Link Status: ${w.verificationStatus} — ${w.fullName}`,
      message:
        w.verificationStatus === 'Verified'
          ? `Approved for ${w.relationshipType} access (${w.studentCode}).`
          : w.rejectionReason || w.remarks || 'Pending Registrar legal document verification.',
      category: 'GUARDIANSHIP',
      studentCode: w.studentCode,
      timestamp: 'Synced',
      isRead: w.verificationStatus === 'Verified',
    }));

    return {
      success: true,
      guardian: {
        id: guardian.id,
        fullName: this.formatPersonName(guardian.person),
        firstName: guardian.person.firstName,
        lastName: guardian.person.lastName,
        email: guardian.person.userAccount?.email || guardian.person.primaryEmail || '',
        phone: guardian.person.primaryPhone || '',
        nationalId: guardian.nationalId || '',
        address: guardian.address || '',
        occupation: guardian.occupation || '',
        preferredChannel: guardian.preferredChannel,
        defaultRelationship: guardian.defaultRelationship || 'LegalGuardian',
        username: guardian.person.userAccount?.username || '',
        accountStatus: guardian.person.userAccount?.status || 'Unknown',
        mustChangePassword: Boolean(guardian.person.userAccount?.mustChangePassword),
        activatedAt: guardian.person.userAccount?.activatedAt || null,
      },
      wards,
      activeWard,
      announcements,
      notifications,
      requests: [
        ...docRequests.map((d) => ({
          id: d.id,
          ticketNumber: d.id.slice(0, 8).toUpperCase(),
          studentId: d.studentId,
          category: d.docType,
          status: d.status,
          createdAt: d.createdAt,
        })),
        ...guardianAuditActions.map((a) => ({
          id: a.id,
          ticketNumber: `GRD-${a.id.slice(0, 6).toUpperCase()}`,
          category: a.action,
          details: a.afterRedacted,
          status: 'Submitted',
          createdAt: a.createdAt,
        })),
      ],
    };
  }

  async submitGuardianPortalAction(
    session: SmisSession,
    body: {
      actionType: 'ABSENCE_NOTE' | 'INQUIRY' | 'PAYMENT_SLIP';
      studentId: string;
      subject?: string;
      message?: string;
      attendanceDate?: string;
      periodLabel?: string;
      amountEtb?: number;
      transactionRef?: string;
      documentFileId?: string;
    },
  ) {
    const guardian = await this.prisma.guardian.findUnique({
      where: { personId: session.personId },
    });
    if (!guardian) throw Errors.notFound('Guardian profile not found.');

    const link = await this.prisma.parentStudentLink.findUnique({
      where: {
        ic_03_unique_guardian_student: {
          guardianId: guardian.id,
          studentId: body.studentId,
        },
      },
      include: { student: true },
    });

    if (!link || !link.isActive || link.verificationStatus !== 'Verified') {
      throw Errors.notFound('Verified guardian link for this student was not found.');
    }

    const actionMap = {
      ABSENCE_NOTE: 'GUARDIAN_ABSENCE_NOTE',
      INQUIRY: 'GUARDIAN_INQUIRY',
      PAYMENT_SLIP: 'GUARDIAN_PAYMENT_SLIP',
    } as const;

    await this.audit.log({
      entityType: 'Student',
      entityId: link.studentId,
      action: actionMap[body.actionType],
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_12,
      afterState: {
        guardianId: guardian.id,
        studentCode: link.student.studentCode,
        subject: body.subject || body.periodLabel || 'Guardian Submission',
        message: body.message || '',
        attendanceDate: body.attendanceDate || null,
        amountEtb: body.amountEtb ?? null,
        transactionRef: body.transactionRef || null,
        documentFileId: body.documentFileId || null,
      },
    });

    if (body.actionType === 'INQUIRY') {
      await this.prisma.documentRequest.create({
        data: {
          studentId: link.studentId,
          requestedByUserId: session.userId,
          docType: body.subject?.slice(0, 60) || 'GuardianInquiry',
          status: 'Submitted',
        },
      });
    }

    this.publishSync('GUARDIAN_ACTION_SUBMITTED', link.studentId);
    return {
      success: true,
      referenceId: `GRD-${Date.now()}`,
      status: 'Submitted',
    };
  }
}
