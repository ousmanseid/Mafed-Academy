import { isAcademicDocumentType } from '../student-services/document-request-workflow.js';
import { readableBySql } from '../communications/announcement-audience.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { cardVerifyPath } from '../student-services/digital-student-card.service.js';
import { receiptVerifyPath } from '../finance/receipt.service.js';
import * as crypto from 'node:crypto';
import * as argon2 from 'argon2';
import { Prisma } from '@prisma/client';
import { ATTENDANCE_INSTRUCTOR_JOINS } from '../attendance/attendance-course.sql.js';
import { countByStatus, summarizeAttendance } from '../attendance/attendance-summary.js';
import {
  ActorCode,
  ETHIOPIAN_PHONE_FORMAT_MESSAGE,
  Errors,
  OutboxEventType,
  ethiopianPhoneVariants,
  normalizeEthiopianPhone,
  type ParentLinkStatusChangedPayload,
} from '@mafed/shared';
import { PrismaService, runWithConcurrency } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { AccountService } from '../auth/account.service.js';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL, type EmailDispatchResult } from '../iam/iam-mailer.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { YearResultsService } from '../examinations/year-results.service.js';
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
  /**
   * When true (default) the student's account becomes guardian-managed (accountManagementMode 'Guardian').
   * Registration in Self mode still links the guardian's own account but leaves the student managing theirs.
   */
  guardianManagesStudentAccount?: boolean;
}

/** The card a guardian sees, with the address that proves it is genuine instead of the stored code itself. */
function withVerifyUrl(card: any) {
  if (!card) return null;
  const { qrTokenHash, ...rest } = card;
  return { ...rest, verifyUrl: qrTokenHash ? cardVerifyPath({ cardSerial: card.cardSerial, qrTokenHash }) : null };
}

/** Repeats the last id up to the next power of two, so lists of many different lengths share a few statements. */
function padIdList(ids: string[]): string[] {
  if (ids.length <= 4) return ids;
  const size = 2 ** Math.ceil(Math.log2(ids.length));
  return [...ids, ...Array<string>(size - ids.length).fill(ids[ids.length - 1]!)];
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
    @Optional() private readonly yearResults?: YearResultsService,
  ) { }

  /**
   * The ward's average and rank for the overview, from the shared results table the student and the staff see. A single
   * semester is named as such, never shown as the annual average.
   */
  private async wardStanding(
    enrollment: { id: string; academicYearId: string; gradeId: string; status: string } | null | undefined,
  ): Promise<{ average: number | null; label: string; rankLabel: string }> {
    const none = { average: null, label: 'Annual average', rankLabel: 'No published average yet' };
    if (!enrollment || !this.yearResults) return none;
    const row = await this.yearResults.forEnrollment(enrollment).then((x) => x.row, () => null);
    if (!row) return none;
    const place = (rank: number | null, of: number | null | undefined) => (rank ? `Rank in grade ${rank}${of ? ` / ${of}` : ''}` : 'Not ranked yet');
    if (row.yearly.average !== null) {
      return { average: row.yearly.average, label: 'Annual average', rankLabel: place(row.yearly.gradeRank, row.yearly.rankedGradeCount) };
    }
    for (const [n, s] of [[2, row.semester2], [1, row.semester1]] as const) {
      if (s.average === null) continue;
      return s.includesPreviousSchool
        ? { average: s.previousSchool?.average ?? s.average, label: `Semester ${n} average (previous school)`, rankLabel: s.previousSchool?.rank ? `Rank ${s.previousSchool.rank} at the previous school` : 'No rank reported' }
        : { average: s.average, label: `Semester ${n} average`, rankLabel: place(s.gradeRank, s.rankedGradeCount) };
    }
    return none;
  }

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
    assignedByUserId?: string | null,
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

    const token = await this.prisma.activationToken.create({
      data: {
        userId: params.userId,
        tokenHash,
        purpose: 'Activation',
        channel: 'Email',
        expiresAt,
      },
      select: { id: true },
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

    // A link that never reached the guardian must not count as "already invited": retire it so the next
    // registration, resend or applicant request sends a fresh invitation instead of pointing to a lost email.
    if (!mail.sent) {
      await this.prisma.activationToken.update({ where: { id: token.id }, data: { consumedAt: new Date() } });
    }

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

  /**
   * Finds the guardian by email or phone (any stored spelling) or creates them, and makes sure they have their own
   * user account (PendingActivation until they set a password) with the Guardian role. Never creates a second
   * guardian or account for the same person. Refuses an email that belongs to an enrolled student.
   */
  private async resolveGuardianAccount(
    input: GuardianInputDto,
    caller: { userId: string | null; actorCode: string },
    ctx: {
      cleanEmail: string;
      cleanPhone: string;
      phoneVariants: string[];
      relationshipType: string;
      firstName: string;
      middleName: string;
      lastName: string;
      cleanName: string;
    },
  ) {
    const { cleanEmail, cleanPhone, phoneVariants, relationshipType, firstName, middleName, lastName, cleanName } = ctx;
    if (!input.guardianId && cleanEmail === OFFICIAL_SCHOOL_EMAIL) {
      throw Errors.conflict(
        `Email '${cleanEmail}' is the official school address and cannot be assigned as a student's parent/guardian account. Please enter the guardian's own email address.`,
      );
    }
    const findCandidate = () =>
      this.prisma.guardian.findFirst({
        where: {
          OR: [
            { person: { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } } },
            { person: { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } } },
            // Same number in any stored spelling (0911…, +251911…): one guardian, never a duplicate.
            { person: { primaryPhone: { in: phoneVariants } } },
          ],
        },
        include: { person: { include: { userAccount: true } } },
      });
    const [guardianRole, named, matched] = await Promise.all([
      this.prisma.role.findUnique({ where: { code: ActorCode.ACT_12 } }),
      input.guardianId
        ? this.prisma.guardian.findUnique({
          where: { id: input.guardianId },
          include: { person: { include: { userAccount: true } } },
        })
        : null,
      input.guardianId ? null : findCandidate(),
    ]);
    if (!guardianRole) {
      throw Errors.notFound('Guardian role ACT-12 is not configured in the database.');
    }

    let guardian = named;

    if (!guardian) {
      const candidate = input.guardianId ? await findCandidate() : matched;
      if (candidate) {
        // Security invariant: never merge a different person onto an existing guardian/staff record
        // solely because they share a phone number (e.g., family/office/shared phone).
        const existingEmails = [
          candidate.person?.primaryEmail,
          candidate.person?.userAccount?.email,
        ]
          .map((e) => (e || '').trim().toLowerCase())
          .filter(Boolean);
        const emailMatches = existingEmails.includes(cleanEmail);
        if (existingEmails.length === 0 || emailMatches) {
          guardian = candidate;
        }
      }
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
        include: {
          student: true,
          guardian: true,
          userAccount: {
            include: {
              userRoles: {
                where: { revokedAt: null },
                include: { role: { select: { code: true } } },
              },
            },
          },
        },
      });

      if (conflictingPerson?.student) {
        throw Errors.conflict(
          `Email '${cleanEmail}' belongs to an enrolled student account and cannot be used for an independent guardian.`,
        );
      }
      if (
        conflictingPerson?.userAccount?.userRoles?.some(
          (ur) => !ur.revokedAt && ur.role?.code === ActorCode.ACT_01,
        )
      ) {
        throw Errors.conflict(
          `Email '${cleanEmail}' belongs to a Super Admin system account and cannot be assigned as a student's parent/guardian.`,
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
              idDocumentFileId: input.legalDocumentFileId || null,
            },
          });

          const acct =
            conflictingPerson.userAccount ??
            (await tx.userAccount.create({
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
            }));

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
            idDocumentFileId: input.legalDocumentFileId || null,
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
      if (input.legalDocumentFileId && !guardian.idDocumentFileId) gUpdates.idDocumentFileId = input.legalDocumentFileId;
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
    return { guardian, userAccount, reusedExistingGuardian };
  }

  async provisionOrLinkGuardianForStudent(
    input: GuardianInputDto & { studentId: string; studentCode?: string },
    caller: { userId: string; actorCode: string },
  ) {
    const cleanEmail = String(input.email || '').trim().toLowerCase();
    // Stored in international form (+2519XXXXXXXX / +2517XXXXXXXX); existing rows may hold older spellings.
    const cleanPhone = normalizeEthiopianPhone(input.phone) || '';
    const phoneVariants = ethiopianPhoneVariants(cleanPhone);
    const relationshipType = this.normalizeRelationship(input.relationshipType);
    const { firstName, middleName, lastName, clean: cleanName } = this.splitFullName(input.fullName);

    if (!cleanName || cleanName.length < 2) {
      throw Errors.validation('Guardian full name is required.');
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw Errors.validation('Valid guardian email address is required for account activation.');
    }
    if (!cleanPhone) {
      throw Errors.validation(`Guardian phone: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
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

    const { guardian, userAccount, reusedExistingGuardian } = await this.resolveGuardianAccount(input, caller, {
      cleanEmail,
      cleanPhone,
      phoneVariants,
      relationshipType,
      firstName,
      middleName,
      lastName,
      cleanName,
    });

    const awaitsActivation = userAccount.status === 'PendingActivation' || userAccount.status === 'Invited';
    const [existingLink, liveInvite] = await Promise.all([
      this.prisma.parentStudentLink.findUnique({
        where: {
          ic_03_unique_guardian_student: {
            guardianId: guardian.id,
            studentId: student.id,
          },
        },
      }),
      awaitsActivation
        ? this.prisma.activationToken.findFirst({
          where: { userId: userAccount.id, purpose: 'Activation', consumedAt: null, expiresAt: { gt: new Date() } },
          select: { id: true },
        })
        : null,
    ]);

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

      if (input.guardianManagesStudentAccount !== false) {
        await tx.student.update({
          where: { id: student.id },
          data: { accountManagementMode: 'Guardian' },
        });
      }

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



    if (liveInvite) {
      // Invited when the application was submitted and the link still works: keep that link (no second,
      // confusing invitation) and tell the guardian the student is now registered.
      const guardianEmail = (userAccount.email || cleanEmail).trim();
      const sentRes = await this.mailer.sendGuardianNotice({
        toEmail: guardianEmail,
        fullName: this.formatPersonName(guardian.person) || cleanName,
        subject: `Student ${student.studentCode} registered at Mafed Academy`,
        title: 'Student Registered',
        paragraphs: [
          `The student you applied for is now registered at Mafed Academy (student ID ${student.studentCode}) and is linked to your Parent Portal account as ${relationshipType}.`,
          'To sign in, first activate your account with the invitation link we emailed you earlier and choose your own password. If you cannot find it, the applicant can ask for a new invitation on the application status page.',
        ],
        templateType: 'GUARDIAN_STUDENT_REGISTERED_NOTICE',
        dedupeKey: `grd_reg_${guardian.id}_${student.id}`,
      });
      emailDispatch = { sent: sentRes.sent, status: sentRes.status, error: sentRes.error || null, toEmail: guardianEmail };
    } else if (awaitsActivation) {
      // No working link left (expired or used up): send a fresh invitation; only the newest link works.
      await this.prisma.activationToken.updateMany({
        where: { userId: userAccount.id, purpose: 'Activation', consumedAt: null },
        data: { consumedAt: new Date() },
      });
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
      const sentRes = await this.mailer.sendGuardianNotice({
        toEmail: guardianEmail,
        fullName: guardianName,
        subject: `Student ${student.studentCode} linked to your Parent Portal`,
        title: 'Student Linked to Your Account',
        paragraphs: [
          `You have been linked as ${relationshipType} of student ${student.studentCode} on the Mafed Academy Parent Portal (link status: ${nextStatus}).`,
          nextStatus === 'Verified'
            ? 'Sign in with your existing account to see the student\'s courses, results, attendance and fees.'
            : 'The Registrar verifies the link; the student\'s academic and fee details appear once it is verified. Sign in with your existing account.',
        ],
        actionLabel: 'Sign in',
        actionPath: '/login',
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

  /**
   * The guardian named on a submitted admission application gets their own account before any student record
   * exists: the guardian is found (by email or phone) or created with a PendingActivation account and the
   * Guardian role, the application keeps the guardian, and an activation invitation (time-limited, single-use
   * link; the guardian sets their own password) is emailed. An already active guardian gets a notice instead of
   * a second account. `resend` issues a fresh link and invalidates the earlier ones. Email failures are recorded
   * (audit) and reported; the Registrar or the applicant can resend.
   */
  async inviteGuardianForApplication(params: {
    applicationId: string;
    guardian: GuardianInputDto;
    actorCode?: string;
    actorUserId?: string | null;
    resend?: boolean;
  }): Promise<{
    guardianId: string;
    accountStatus: string;
    reusedExistingGuardian: boolean;
    emailSent: boolean;
    emailStatus: string;
    emailError: string | null;
  }> {
    const app = await this.prisma.application.findUnique({
      where: { id: params.applicationId },
      select: { id: true, applicationNumber: true, studentName: true, gradeLevel: true, applicantEmail: true, guardianId: true, status: true },
    });
    if (!app) throw Errors.notFound('Application not found.');
    if (app.status === 'Draft' || app.status === 'Withdrawn') {
      throw Errors.illegalState('The guardian is invited once the application is submitted.', 'APPLICATION_NOT_SUBMITTED');
    }
    const input = params.guardian;
    const cleanEmail = String(input.email || '').trim().toLowerCase();
    const cleanPhone = normalizeEthiopianPhone(input.phone) || '';
    const { firstName, middleName, lastName, clean: cleanName } = this.splitFullName(input.fullName);
    if (!cleanName || cleanName.length < 2) throw Errors.validation('Guardian full name is required.');
    if (!cleanEmail || !cleanEmail.includes('@')) throw Errors.validation('Valid guardian email address is required for account activation.');
    if (!cleanPhone) throw Errors.validation(`Guardian phone: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
    if (app.applicantEmail && app.applicantEmail.trim().toLowerCase() === cleanEmail) {
      throw Errors.validation('Guardian email must be different from the student email.');
    }
    const actorCode = params.actorCode ?? 'ACT-13';
    const { guardian, userAccount, reusedExistingGuardian } = await this.resolveGuardianAccount(
      { ...input, guardianId: app.guardianId ?? input.guardianId },
      { userId: params.actorUserId ?? null, actorCode },
      {
        cleanEmail,
        cleanPhone,
        phoneVariants: ethiopianPhoneVariants(cleanPhone),
        relationshipType: this.normalizeRelationship(input.relationshipType),
        firstName,
        middleName,
        lastName,
        cleanName,
      },
    );
    if (app.guardianId !== guardian.id) {
      await this.prisma.application.update({ where: { id: app.id }, data: { guardianId: guardian.id } });
    }

    const guardianName = this.formatPersonName(guardian.person) || cleanName;
    const toEmail = (userAccount.email || cleanEmail).trim();
    let emailSent = false;
    let emailStatus = 'NOT_ATTEMPTED';
    let emailError: string | null = null;

    if (userAccount.status === 'PendingActivation' || userAccount.status === 'Invited') {
      const now = new Date();
      const live = await this.prisma.activationToken.findFirst({
        where: { userId: userAccount.id, purpose: 'Activation', consumedAt: null, expiresAt: { gt: now } },
        select: { id: true },
      });
      if (live && !params.resend) {
        emailStatus = 'INVITATION_ALREADY_SENT';
      } else {
        if (live) {
          // A fresh link replaces the earlier ones (only the newest invitation works).
          await this.prisma.activationToken.updateMany({
            where: { userId: userAccount.id, purpose: 'Activation', consumedAt: null },
            data: { consumedAt: now },
          });
        }
        const sent = await this.dispatchGuardianActivationInvite({
          guardianId: guardian.id,
          userId: userAccount.id,
          username: userAccount.username,
          toEmail,
          fullName: guardianName,
          actorUserId: params.actorUserId ?? '',
          actorCode,
        });
        emailSent = sent.sent;
        emailStatus = sent.status;
        emailError = sent.error || null;
      }
    } else if (userAccount.status === 'Active') {
      const sent = await this.mailer.sendGuardianNotice({
        toEmail,
        fullName: guardianName,
        subject: `Admission application ${app.applicationNumber} received`,
        title: 'Admission Application Received',
        paragraphs: [
          `The admission application ${app.applicationNumber} for ${app.studentName ?? 'your child'} (${app.gradeLevel ?? 'admission'}) has been submitted, with you as the guardian.`,
          'The Admissions Office will review it. Once the student is registered, they appear in your Parent Portal under the same account; no new account is needed.',
        ],
        actionLabel: 'Open the Parent Portal',
        actionPath: '/login',
        templateType: 'GUARDIAN_APPLICATION_NOTICE',
        dedupeKey: `grd_app_${guardian.id}_${app.applicationNumber}`,
      });
      emailSent = sent.sent;
      emailStatus = sent.status;
      emailError = sent.error || null;
    } else {
      emailStatus = `ACCOUNT_${String(userAccount.status).toUpperCase()}`;
    }

    // In-app note on the guardian's account (read once they sign in).
    const inAppNote = this.prisma.notification
      .create({
        data: {
          recipientUserId: userAccount.id,
          category: 'Announcement',
          title: `Admission application ${app.applicationNumber} submitted`,
          body: `${app.studentName ?? 'Your child'} applied for ${app.gradeLevel ?? 'admission'}. The Admissions Office will review the application; you will see the student here once they are registered.`,
        },
      })
      .catch(() => undefined);

    await this.audit.log({
      entityType: 'Application',
      entityId: app.id,
      eventCategory: 'Auth',
      action: params.resend ? 'GUARDIAN_INVITATION_RESENT' : 'GUARDIAN_INVITED_FROM_APPLICATION',
      actorUserId: params.actorUserId ?? undefined,
      actorCode,
      afterState: {
        applicationNumber: app.applicationNumber,
        guardianId: guardian.id,
        accountStatus: userAccount.status,
        reusedExistingGuardian,
        toEmail,
        emailSent,
        emailStatus,
        emailError,
      },
    });
    await inAppNote;
    return { guardianId: guardian.id, accountStatus: userAccount.status, reusedExistingGuardian, emailSent, emailStatus, emailError };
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

    const [existingGuardian, existingPerson, guardianRole, username] = await Promise.all([
      this.prisma.guardian.findFirst({
        where: {
          OR: [
            { person: { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } } },
            { person: { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } } },
          ],
        },
        include: { person: { include: { userAccount: true } } },
      }),
      this.prisma.person.findFirst({
        where: {
          OR: [
            { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } },
            { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } },
          ],
        },
        include: { student: true, userAccount: true },
      }),
      this.prisma.role.findUnique({ where: { code: ActorCode.ACT_12 } }),
      this.ensureUniqueUsername(cleanName),
    ]);
    if (existingGuardian) {
      throw Errors.conflict(
        `A guardian account already exists for '${cleanEmail}' (${this.formatPersonName(existingGuardian.person)}). Use Link Student to attach wards without duplicating accounts.`,
      );
    }

    if (existingPerson?.student) {
      throw Errors.conflict(
        `Email '${cleanEmail}' is already assigned to a student account.`,
      );
    }

    if (!guardianRole) throw Errors.notFound('Guardian role ACT-12 missing.');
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
    if (account && account.status === 'Active') {
      throw Errors.conflict(
        'This guardian has already activated their account. They can sign in, or use "Forgot password" on the login page.',
        'ACCOUNT_ALREADY_ACTIVE',
      );
    }
    if (account && account.status !== 'PendingActivation' && account.status !== 'Invited') {
      throw Errors.conflict(`The guardian account is ${account.status}; an activation link cannot be sent.`, 'ACCOUNT_NOT_ACTIVATABLE');
    }
    if (account) {
      // Throttle repeated clicks: one invitation per guardian every 2 minutes.
      const recent = await this.prisma.activationToken.findFirst({
        where: { userId: account.id, purpose: 'Activation', createdAt: { gt: new Date(Date.now() - 2 * 60 * 1000) }, consumedAt: null },
        select: { id: true },
      });
      if (recent) {
        throw Errors.conflict('An invitation was sent less than 2 minutes ago. Wait a moment before sending another.', 'INVITATION_RECENTLY_SENT');
      }
      // Only the newest link works.
      await this.prisma.activationToken.updateMany({
        where: { userId: account.id, purpose: 'Activation', consumedAt: null },
        data: { consumedAt: new Date() },
      });
    }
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
    const [student, existing] = await Promise.all([
      this.prisma.student.findFirst({
        where: body.studentId
          ? { id: body.studentId }
          : body.studentCode
            ? { studentCode: body.studentCode.trim() }
            : { id: '00000000-0000-0000-0000-000000000000' },
      }),
      body.guardianId
        ? this.prisma.guardian.findUnique({
          where: { id: body.guardianId },
          include: { person: { include: { userAccount: true } } },
        })
        : null,
    ]);
    if (!student) throw Errors.notFound('Target student not found.');

    if (body.guardianId) {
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

  async listRegistrarGuardiansAndLinks(query?: { q?: string; status?: string; limit?: number | string }) {
    // Search, status filter, ordering, exact totals and the page limit all run in PostgreSQL; only the
    // rows on the returned pages are loaded in full. Previously every guardian and link was loaded and
    // filtered in Node (9.3 MB and ~1.7 s at 3,600 students). The response shape is unchanged.
    const q = String(query?.q || '').trim();
    const requested = Number(query?.limit);
    const limit = Number.isFinite(requested) && requested > 0 ? Math.min(Math.floor(requested), 1000) : 100;
    const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const statusFilter = query?.status && query.status !== 'ALL' ? String(query.status) : null;

    const fullName = (alias: 'gp' | 'sp') =>
      Prisma.raw(
        `concat_ws(' ', NULLIF(${alias}.first_name, ''), NULLIF(${alias}.middle_name, ''), NULLIF(${alias}.last_name, ''))`,
      );
    const linkFrom = Prisma.sql`
      FROM parent_student_link l
      JOIN guardian g ON g.id = l.guardian_id
      JOIN person gp ON gp.id = g.person_id
      LEFT JOIN user_account gua ON gua.person_id = gp.id
      JOIN student s ON s.id = l.student_id
      JOIN person sp ON sp.id = s.person_id`;
    // Same fields the page searched before: guardian name, email, phone, national ID; student name, code.
    const linkWhere = Prisma.sql`
      (${statusFilter}::text IS NULL OR l.verification_status = ${statusFilter})
      AND (${like}::text IS NULL
        OR ${fullName('gp')} ILIKE ${like}
        OR COALESCE(NULLIF(gua.email, ''), gp.primary_email, '') ILIKE ${like}
        OR COALESCE(gp.primary_phone, '') ILIKE ${like}
        OR COALESCE(g.national_id, '') ILIKE ${like}
        OR ${fullName('sp')} ILIKE ${like}
        OR s.student_code ILIKE ${like})`;
    const linkPage = (extra: Prisma.Sql) => this.prisma.$queryRaw<Array<{ id: string; total: number }>>`
      SELECT l.id, COUNT(*) OVER()::int AS total
      ${linkFrom}
      WHERE ${linkWhere} AND ${extra}
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT ${limit}`;

    const [pendingPage, historyPage, allPage, guardianPage, statsRows, grades, sections, years, users] =
      await Promise.all([
        linkPage(Prisma.sql`l.is_active AND l.verification_status IN ('Pending', 'MoreDocumentsRequested')`),
        linkPage(Prisma.sql`l.verification_status NOT IN ('Pending', 'MoreDocumentsRequested')`),
        linkPage(Prisma.sql`TRUE`),
        this.prisma.$queryRaw<Array<{ id: string; total: number }>>`
          SELECT g.id, COUNT(*) OVER()::int AS total
          FROM guardian g
          JOIN person gp ON gp.id = g.person_id
          LEFT JOIN user_account gua ON gua.person_id = gp.id
          WHERE ${like}::text IS NULL
            OR ${fullName('gp')} ILIKE ${like}
            OR COALESCE(NULLIF(gua.email, ''), gp.primary_email, '') ILIKE ${like}
            OR COALESCE(gp.primary_phone, '') ILIKE ${like}
            OR COALESCE(g.national_id, '') ILIKE ${like}
            OR COALESCE(gua.username, '') ILIKE ${like}
            OR EXISTS (
              SELECT 1 FROM parent_student_link l
              JOIN student s ON s.id = l.student_id
              JOIN person sp ON sp.id = s.person_id
              WHERE l.guardian_id = g.id AND (s.student_code ILIKE ${like} OR ${fullName('sp')} ILIKE ${like})
            )
          ORDER BY g.created_at DESC, g.id DESC
          LIMIT ${limit}`,
        this.prisma.$queryRaw<
          Array<{
            totalGuardians: number;
            pendingCount: number;
            verifiedCount: number;
            rejectedCount: number;
            revokedCount: number;
          }>
        >`
          SELECT
            (SELECT COUNT(*)::int FROM guardian) AS "totalGuardians",
            COUNT(*) FILTER (WHERE is_active AND verification_status IN ('Pending', 'MoreDocumentsRequested'))::int AS "pendingCount",
            COUNT(*) FILTER (WHERE is_active AND verification_status = 'Verified')::int AS "verifiedCount",
            COUNT(*) FILTER (WHERE verification_status = 'Rejected')::int AS "rejectedCount",
            COUNT(*) FILTER (WHERE verification_status = 'Revoked' OR NOT is_active)::int AS "revokedCount"
          FROM parent_student_link`,
        this.prisma.grade.findMany({ select: { id: true, name: true } }),
        this.prisma.section.findMany({ select: { id: true, name: true } }),
        this.prisma.academicYear.findMany({ select: { id: true, name: true } }),
        this.prisma.userAccount.findMany({
          where: { userRoles: { some: { role: { code: { in: ['ACT-01', 'ACT-02', 'ACT-03', 'ACT-04'] } } } } },
          select: { id: true, username: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
        }),
      ]);

    const pageLinkIds = Array.from(new Set([...pendingPage, ...historyPage, ...allPage].map((r) => r.id)));
    const pageGuardianIds = guardianPage.map((r) => r.id);
    // Each list length is a statement of its own for the database, and a new statement costs an extra round trip.
    const listedLinkIds = padIdList(pageLinkIds);
    const listedGuardianIds = padIdList(pageGuardianIds);

    // Full rows for the page links, plus every link of the listed guardians (their `links` and counts).
    // The guardians, documents and activation emails of those rows are read in the same trip.
    const [links, guardians, files, emailAudits] = await Promise.all([
      pageLinkIds.length || pageGuardianIds.length
        ? this.prisma.parentStudentLink.findMany({
          where: { OR: [{ id: { in: listedLinkIds } }, { guardianId: { in: listedGuardianIds } }] },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          include: {
            student: {
              select: {
                studentCode: true,
                person: { select: { firstName: true, middleName: true, lastName: true } },
                enrollments: {
                  orderBy: { enrolledAt: 'desc' },
                  take: 1,
                  select: { gradeId: true, sectionId: true, academicYearId: true },
                },
              },
            },
          },
        })
        : [],
      pageLinkIds.length || pageGuardianIds.length
        ? this.prisma.guardian.findMany({
          where: { OR: [{ id: { in: listedGuardianIds } }, { parentStudentLinks: { some: { id: { in: listedLinkIds } } } }] },
          select: {
            id: true,
            personId: true,
            nationalId: true,
            address: true,
            occupation: true,
            preferredChannel: true,
            defaultRelationship: true,
            notes: true,
            person: {
              select: {
                firstName: true,
                middleName: true,
                lastName: true,
                primaryEmail: true,
                primaryPhone: true,
                userAccount: {
                  select: { id: true, username: true, email: true, status: true, activatedAt: true, lastLoginAt: true },
                },
              },
            },
          },
        })
        : Promise.resolve([]),
      pageLinkIds.length
        ? this.prisma.$queryRaw<Array<{ id: string; originalFilename: string; mimeType: string }>>`
          SELECT DISTINCT f.id, f.original_filename AS "originalFilename", f.mime_type AS "mimeType"
          FROM parent_student_link l
          JOIN document_file f ON f.id = l.legal_document_file_id
          WHERE l.id = ANY(${pageLinkIds}::uuid[])`
        : [],
      // Latest activation email per listed guardian. Previously only the 250 newest dispatches overall
      // were consulted, so older guardians showed no dispatch at all.
      pageGuardianIds.length
        ? this.prisma.auditLog.findMany({
          where: { targetEntity: 'Guardian', targetId: { in: listedGuardianIds }, action: 'GUARDIAN_ACTIVATION_EMAIL' },
          orderBy: { createdAt: 'desc' },
          take: pageGuardianIds.length * 10,
          select: { targetId: true, afterRedacted: true, createdAt: true },
        })
        : Promise.resolve([]),
    ]);

    const linkById = new Map(links.map((l) => [l.id, l]));
    const guardianById = new Map(guardians.map((g) => [g.id, g]));
    const linksByGuardianId = new Map<string, typeof links>();
    for (const l of links) {
      const arr = linksByGuardianId.get(l.guardianId) ?? [];
      arr.push(l);
      linksByGuardianId.set(l.guardianId, arr);
    }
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

    type LinkRow = (typeof links)[number];
    const mapLink = (l: LinkRow) => {
      const g = guardianById.get(l.guardianId);
      const latestEnr = l.student.enrollments[0];
      const docFile = l.legalDocumentFileId ? fileMap.get(l.legalDocumentFileId) || null : null;
      return {
        id: l.id,
        guardianId: l.guardianId,
        guardianName: g ? this.formatPersonName(g.person) : '',
        guardianEmail: g?.person.userAccount?.email || g?.person.primaryEmail || '',
        guardianPhone: g?.person.primaryPhone || '',
        guardianNationalId: g?.nationalId || null,
        guardianAddress: g?.address || null,
        guardianAccountStatus: g?.person.userAccount?.status || 'Unknown',
        guardianUsername: g?.person.userAccount?.username || '',
        studentId: l.studentId,
        studentCode: l.student.studentCode,
        studentName: this.formatPersonName(l.student.person),
        grade: latestEnr ? gradeMap.get(latestEnr.gradeId)?.name || 'Enrolled' : 'Unassigned',
        section: latestEnr?.sectionId ? sectionMap.get(latestEnr.sectionId)?.name || null : null,
        academicYear: latestEnr ? yearMap.get(latestEnr.academicYearId)?.name || '' : '',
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
    };
    const mapPage = (page: Array<{ id: string }>) =>
      page
        .map((r) => linkById.get(r.id))
        .filter((l): l is LinkRow => Boolean(l))
        .map(mapLink);

    type GuardianRow = (typeof guardians)[number];
    const mappedGuardians = pageGuardianIds
      .map((id) => guardianById.get(id))
      .filter((g): g is GuardianRow => Boolean(g))
      .map((g) => {
        const guardianLinks = linksByGuardianId.get(g.id) ?? [];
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
          lastEmailDispatch: latestEmailMap.get(g.id) || null,
          linkedStudentsCount: guardianLinks.filter((l) => l.isActive).length,
          links: guardianLinks.map((l) => {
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
      });

    const totalOf = (page: Array<{ total: number }>) => Number(page[0]?.total ?? 0);
    const stats = statsRows[0];
    return {
      success: true,
      stats: {
        totalGuardians: Number(stats?.totalGuardians ?? 0),
        pendingCount: Number(stats?.pendingCount ?? 0),
        verifiedCount: Number(stats?.verifiedCount ?? 0),
        rejectedCount: Number(stats?.rejectedCount ?? 0),
        revokedCount: Number(stats?.revokedCount ?? 0),
      },
      totals: {
        pendingLinks: totalOf(pendingPage),
        historyLinks: totalOf(historyPage),
        allLinks: totalOf(allPage),
        guardians: totalOf(guardianPage),
      },
      limit,
      pendingLinks: mapPage(pendingPage),
      historyLinks: mapPage(historyPage),
      allLinks: mapPage(allPage),
      guardians: mappedGuardians,
    };
  }

  /** The guardian's own admission applications still on the way to registration (never other guardians'). */
  async listGuardianApplications(personId: string) {
    const apps = await this.prisma.application.findMany({
      where: { guardian: { personId }, status: { notIn: ['Draft', 'Withdrawn', 'Enrolled'] }, enrolledStudentId: null },
      select: { applicationNumber: true, studentName: true, gradeLevel: true, status: true, submittedAt: true, updatedAt: true },
      orderBy: { submittedAt: 'desc' },
      take: 20,
    });
    return apps.map((a) => ({
      applicationNumber: a.applicationNumber,
      studentName: a.studentName,
      gradeLevel: a.gradeLevel,
      status: a.status,
      submittedAt: a.submittedAt?.toISOString() ?? null,
      updatedAt: a.updatedAt.toISOString(),
    }));
  }

  /** Course and instructor names for attendance rows, by record id. */
  private async attendanceCourse(ids: string[]) {
    const out = new Map<string, { subjectName: string | null; subjectCode: string | null; instructorName: string | null; recordedByName: string | null }>();
    if (!ids.length) return out;
    const rows = await this.prisma.$queryRaw<Array<{ id: string; subjectName: string | null; subjectCode: string | null; instructorName: string | null; recordedByName: string | null }>>`
      SELECT ar.id, sj.name AS "subjectName", sj.code AS "subjectCode", ins.full_name AS "instructorName", rb.full_name AS "recordedByName"
        FROM attendance_record ar
        LEFT JOIN subject sj ON sj.id = ar.subject_id
        ${ATTENDANCE_INSTRUCTOR_JOINS}
       WHERE ar.id = ANY(${ids}::uuid[])`;
    for (const r of rows) out.set(r.id, { subjectName: r.subjectName, subjectCode: r.subjectCode, instructorName: r.instructorName, recordedByName: r.recordedByName });
    return out;
  }

  async getGuardianPortalPayload(session: SmisSession, requestedStudentId?: string) {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      return await this.getGuardianPortalPayloadRaw(session, requestedStudentId);
    }

    const guardianInclude = {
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
        orderBy: [{ isPrimary: 'desc' as const }, { createdAt: 'asc' as const }],
        include: {
          student: {
            include: {
              person: {
                include: {
                  userAccount: { select: { username: true, email: true, status: true } },
                },
              },
              enrollments: { orderBy: { enrolledAt: 'desc' as const } },
            },
          },
        },
      },
    };

    // Fetch guardian record concurrently with reference catalogs and the guardian's audit log actions.
    let [guardian, years, grades, sections, streams, announcements, guardianAuditActions, dbNotifications] =
      await Promise.all([
        this.prisma.guardian.findUnique({
          where: { personId: session.personId },
          include: guardianInclude,
        }),
        this.prisma.academicYear.findMany({ take: 50 }),
        this.prisma.grade.findMany({ take: 50 }),
        this.prisma.section.findMany({ take: 200 }),
        this.prisma.stream.findMany({ take: 50 }),
        this.prisma.announcement.findMany({
          where: { status: 'Published', audienceScope: { in: ['Public', 'AllAuthenticated'] } },
          orderBy: { publishedAt: 'desc' },
          take: 15,
        }),
        this.prisma.auditLog.findMany({
          where: {
            actorUserId: session.userId,
            action: { in: ['GUARDIAN_ABSENCE_NOTE', 'GUARDIAN_INQUIRY', 'GUARDIAN_PAYMENT_SLIP'] },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        typeof (this.prisma as any).notification?.findMany === 'function'
          ? this.prisma.notification.findMany({
            where: { recipientUserId: session.userId },
            orderBy: { createdAt: 'desc' },
            take: 40,
          })
          : Promise.resolve([]),
      ]);

    if (!guardian) {
      guardian = await this.prisma.guardian.create({
        data: { personId: session.personId, preferredChannel: 'EMAIL' },
        include: guardianInclude,
      });
    }

    const verifiedStudentIds = guardian.parentStudentLinks
      .filter((l) => l.verificationStatus === 'Verified')
      .map((l) => l.studentId);

    const docRequests = verifiedStudentIds.length
      ? await this.prisma.documentRequest.findMany({
        where: { studentId: { in: verifiedStudentIds } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      })
      : [];

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const streamMap = new Map(streams.map((st) => [st.id, st]));

    // Load all linked wards concurrently instead of awaiting sequentially per child.
    const wards = await Promise.all(
      guardian.parentStudentLinks.map(async (link) => {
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

        const enrIds = st.enrollments.map((e) => e.id);
        const [academicResult, financeResult] = await Promise.all([
          canViewAcademic
            ? Promise.all([
              this.academicRecords
                ? (this.academicRecords as any)
                  .getStudentAcademicHistory(st.id, session, {
                    student: st,
                    years,
                    grades,
                    sections,
                    streams,
                    authorized: true,
                  })
                  .catch(() => null)
                : Promise.resolve(null),
              activeEnr
                ? this.prisma.studentCourseRegistration.findMany({
                  where: { studentEnrollmentId: activeEnr.id, status: { not: 'Dropped' } },
                  take: 100,
                  include: { subject: { include: { department: true } } },
                  orderBy: [{ semester: 'asc' }, { subject: { name: 'asc' } }],
                })
                : Promise.resolve([]),
              activeEnr?.sectionId && typeof (this.prisma as any).teacherAssignment?.findMany === 'function'
                ? this.prisma.teacherAssignment.findMany({
                  where: {
                    academicYearId: activeEnr.academicYearId,
                    sectionId: activeEnr.sectionId,
                    isActive: true,
                  },
                  take: 50,
                  include: { employee: { include: { person: true } } },
                  orderBy: [{ assignmentRole: 'asc' }, { createdAt: 'asc' }],
                })
                : Promise.resolve([]),
              enrIds.length
                ? this.prisma.attendanceRecord.findMany({
                  where: { studentEnrollmentId: { in: enrIds } },
                  orderBy: { attendanceDate: 'desc' },
                  take: 60,
                })
                : Promise.resolve([]),
              enrIds.length
                ? this.prisma.digitalIdCard.findMany({
                  where: { studentEnrollmentId: { in: enrIds }, status: 'Active' },
                  orderBy: { issuedAt: 'desc' },
                  take: 1,
                })
                : Promise.resolve([]),
            ])
            : Promise.resolve(null),
          canViewFinance
            ? Promise.all([
              this.prisma.invoice.findMany({
                // Enrollment invoices, and a returning student's re-enrollment invoice before the Registrar links it.
                where: {
                  status: { not: 'Cancelled' },
                  OR: [{ studentEnrollmentId: { in: enrIds } }, { studentEnrollmentId: null, returningCase: { studentId: st.id } }],
                },
                include: {
                  monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
                  // Older invoices have no period obligations: their verified payments are what was paid.
                  payments: { where: { status: { in: ['Verified', 'Allocated', 'Receipted'] } }, select: { amount: true }, take: 50 },
                },
                take: 100,
                orderBy: { issuedAt: 'desc' },
              }),
              this.prisma.payment.findMany({
                where: { studentId: st.id },
                take: 100,
                include: { receipt: { select: { receiptNumber: true, paymentId: true, amountEtb: true, issuedAt: true } } },
                orderBy: { createdAt: 'desc' },
              }),
            ])
            : Promise.resolve(null),
        ]);

        if (academicResult) {
          const [historyRes, courseRegs, teacherAssignments, attRows, idCards] = academicResult;
          const teacherBySubject = new Map<string, string>();
          for (const ta of teacherAssignments as any[]) {
            if (!teacherBySubject.has(ta.subjectId) && ta.employee?.person) {
              teacherBySubject.set(ta.subjectId, this.formatPersonName(ta.employee.person));
            }
          }
          academicHistory = historyRes?.groupedYears || [];
          enrolledSubjects = courseRegs.map((cr: any) => ({
            id: cr.id,
            subjectId: cr.subjectId,
            code: cr.subject.code,
            name: cr.subject.name,
            departmentName: cr.subject.department?.name || 'General',
            semester: cr.semester,
            maxMarks: Number(cr.maxMarks || 100),
            status: cr.status,
            teacherName: teacherBySubject.get(cr.subjectId) || null,
          }));
          const attCourse = await this.attendanceCourse(attRows.map((a: any) => a.id));
          attendance = attRows.map((a: any) => ({
            id: a.id,
            attendanceDate: a.attendanceDate.toISOString().slice(0, 10),
            periodNo: a.periodNo ?? null,
            status: a.status,
            ...(attCourse.get(a.id) ?? { subjectName: null, subjectCode: null, instructorName: null, recordedByName: null }),
          }));
          digitalIdCard = withVerifyUrl(idCards[0]);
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

        if (financeResult) {
          const [invRows, payRows] = financeResult;
          invoices = invRows.map((inv: any) => {
            const obs: Array<{ amountDue: unknown; amountAllocated: unknown; status: string }> = inv.monthlyObligations ?? [];
            const total = Number(inv.totalAmountEtb);
            const legacyPaid = (inv.payments ?? []).reduce((sum: number, p: { amount: unknown }) => sum + Number(p.amount), 0);
            const paidEtb = obs.length ? obs.reduce((sum, o) => sum + Number(o.amountAllocated), 0) : legacyPaid;
            return {
              id: inv.id,
              invoiceNumber: inv.invoiceNumber,
              totalAmountEtb: total,
              status: inv.status,
              issuedAt: inv.issuedAt,
              paidEtb,
              outstandingEtb: obs.length
                ? obs.reduce((sum, o) => sum + (o.status === 'Adjusted' ? 0 : Math.max(0, Number(o.amountDue) - Number(o.amountAllocated))), 0)
                : inv.status === 'Paid'
                  ? 0
                  : Math.max(0, total - legacyPaid),
            };
          });
          payments = payRows.map((p: any) => ({
            id: p.id,
            amount: Number(p.amount),
            provider: p.provider,
            providerReference: p.providerReference,
            status: p.status,
            receiptNumber: p.receipt?.receiptNumber || null,
            receiptVerifyUrl: p.receipt?.issuedAt ? receiptVerifyPath(p.receipt) : null,
            createdAt: p.createdAt,
          }));
        }

        const totalInvoicedEtb = invoices.reduce((sum, i) => sum + Number(i.totalAmountEtb || 0), 0);
        const settledPaymentsEtb = payments
          .filter((p) => ['Verified', 'Allocated', 'Receipted', 'Completed', 'Settled', 'Paid'].includes(p.status))
          .reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const allocatedEtb = invoices.reduce((sum, i) => sum + Number(i.paidEtb || 0), 0);
        const totalPaidEtb = Math.round((invoices.length ? allocatedEtb : settledPaymentsEtb) * 100) / 100;
        const outstandingFromLedgerEtb =
          Math.round(
            invoices.reduce(
              (sum, i) => sum + (i.outstandingEtb === null || i.outstandingEtb === undefined ? Math.max(0, Number(i.totalAmountEtb || 0) - Number(i.paidEtb || 0)) : Number(i.outstandingEtb)),
              0,
            ) * 100,
          ) / 100;

        const standing = await this.wardStanding(canViewAcademic ? activeEnr : null);
        const cumulativeAverage = standing.average;
        const cohortRankLabel = standing.rankLabel;

        return {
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
          averageLabel: standing.label,
          cohortRankLabel,
          attendance,
          attendanceSummary: summarizeAttendance(countByStatus(attendance as Array<{ status: string }>)),
          finance: {
            invoices,
            payments,
            totalInvoicedEtb,
            totalPaidEtb,
            outstandingBalanceEtb: outstandingFromLedgerEtb,
          },
        };
      }),
    );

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

    const notifications = this.buildGuardianNotifications(wards, dbNotifications ?? [], activeWard);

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

  private buildGuardianNotifications(
    wards: Array<{
      linkId: string;
      studentId: string;
      studentCode: string;
      fullName: string;
      relationshipType: string;
      verificationStatus: string;
      rejectionReason?: string | null;
      remarks?: string | null;
    }>,
    dbNotifications: any[],
    activeWard: { studentCode?: string } | null,
  ) {
    const wardCodeByStudentId = new Map(wards.map((w) => [w.studentId, w.studentCode]));
    const dbItems = dbNotifications.map((n: any) => ({
      id: n.id,
      title: n.title,
      message: n.body,
      category: String(n.category || 'ACADEMIC').toUpperCase(),
      studentCode: n.studentContextId
        ? wardCodeByStudentId.get(n.studentContextId) || ''
        : activeWard?.studentCode || '',
      timestamp: n.createdAt
        ? new Date(n.createdAt).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
        : 'Synced',
      isRead: Boolean(n.readAt),
      source: 'notification' as const,
    }));
    const linkItems = wards.map((w) => ({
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
      source: 'link' as const,
    }));
    return [...dbItems, ...linkItems];
  }

  /**
   * Single-roundtrip PostgreSQL bundle for ACT-12 Parent Portal: loads guardian, linked
   * wards, enrollments, conditional academic & finance records (IC-04), cohort ranking
   * snapshots, announcements, requests, and catalogs in 1 query (0 N+1 per child).
   */
  private async getGuardianPortalPayloadRaw(session: SmisSession, requestedStudentId?: string) {
    const fetchBundle = () =>
      this.prisma.$queryRaw<Array<Record<string, any>>>`
        WITH g AS (
          SELECT gr.id, gr.person_id, gr.occupation, gr.preferred_channel, gr.national_id,
                 gr.address, gr.default_relationship,
                 p.first_name, p.middle_name, p.last_name, p.primary_email, p.primary_phone,
                 ua.username, ua.email AS account_email, ua.status AS account_status,
                 ua.must_change_password, ua.activated_at
            FROM guardian gr
            JOIN person p ON p.id = gr.person_id
            LEFT JOIN user_account ua ON ua.person_id = gr.person_id
           WHERE gr.person_id = ${session.personId}::uuid
           LIMIT 1
        ),
        links AS (
          SELECT
            psl.id AS link_id,
            psl.student_id,
            psl.relationship_type,
            psl.is_primary,
            psl.verification_status,
            psl.academic_access,
            psl.financial_access,
            psl.notification_access,
            psl.is_active,
            psl.remarks,
            psl.rejection_reason,
            psl.legal_document_file_id,
            s.student_code,
            s.current_lifecycle_status,
            sp.first_name, sp.middle_name, sp.last_name, sp.gender,
            COALESCE((
              SELECT json_agg(row_to_json(se_row) ORDER BY se_row."enrolledAt" DESC)
              FROM (
                SELECT se.id, se.academic_year_id AS "academicYearId", se.grade_id AS "gradeId",
                       se.section_id AS "sectionId", se.stream_id AS "streamId",
                       se.status, se.enrolled_at AS "enrolledAt"
                  FROM student_enrollment se
                 WHERE se.student_id = s.id
                 ORDER BY se.enrolled_at DESC
              ) se_row
            ), '[]'::json) AS enrollments,
            CASE
              WHEN psl.verification_status = 'Verified' AND psl.is_active = TRUE AND psl.academic_access = TRUE THEN
                COALESCE((
                  SELECT json_agg(sar_row ORDER BY sar_row."academicYear" DESC, sar_row.grade DESC, sar_row.semester ASC)
                  FROM (
                    SELECT sar.id, sar.student_id AS "studentId", sar.academic_year AS "academicYear",
                           sar.grade, sar.section_name AS "sectionName", sar.school_name AS "schoolName",
                           sar.source_type AS "sourceType", sar.semester, sar.subjects_json AS "subjectsJson",
                           sar.total_marks AS "totalMarks", sar.max_total_marks AS "maxTotalMarks",
                           sar.average_marks AS "averageMarks", sar.semester_rank AS "semesterRank",
                           sar.promotion_status AS "promotionStatus", sar.created_at AS "createdAt"
                      FROM student_academic_record sar
                     WHERE sar.student_id = s.id
                  ) sar_row
                ), '[]'::json)
              ELSE '[]'::json
            END AS raw_academic_records,
            CASE
              WHEN psl.verification_status = 'Verified' AND psl.is_active = TRUE AND psl.academic_access = TRUE THEN
                COALESCE((
                  SELECT json_agg(cr_row)
                  FROM (
                    SELECT cr.id, cr.subject_id AS "subjectId", sub.code, sub.name,
                           COALESCE(d.name, 'General') AS "departmentName",
                           cr.semester, cr.max_marks::double precision AS "maxMarks", cr.status,
                           (
                             SELECT NULLIF(TRIM(BOTH ' ' FROM CONCAT_WS(' ', tp.first_name, tp.last_name)), '')
                               FROM student_enrollment se_cur
                               JOIN teacher_assignment ta
                                 ON ta.academic_year_id = se_cur.academic_year_id
                                AND ta.section_id = se_cur.section_id
                                AND ta.subject_id = cr.subject_id
                                AND ta.is_active = TRUE
                               JOIN employee emp ON emp.id = ta.employee_id
                               JOIN person tp ON tp.id = emp.person_id
                              WHERE se_cur.id = cr.student_enrollment_id
                              ORDER BY (CASE WHEN ta.assignment_role = 'Primary' THEN 0 ELSE 1 END), ta.created_at ASC
                              LIMIT 1
                           ) AS "teacherName"
                      FROM course_registration cr
                      JOIN subject sub ON sub.id = cr.subject_id
                      LEFT JOIN department d ON d.id = sub.department_id
                     WHERE cr.student_enrollment_id = (
                       SELECT se2.id FROM student_enrollment se2
                        WHERE se2.student_id = s.id
                        ORDER BY (CASE WHEN se2.status = 'Active' THEN 0 ELSE 1 END), se2.enrolled_at DESC
                        LIMIT 1
                     )
                       AND cr.status <> 'Dropped'
                     ORDER BY cr.semester ASC, sub.name ASC
                     LIMIT 100
                  ) cr_row
                ), '[]'::json)
              ELSE '[]'::json
            END AS course_regs,
            CASE
              WHEN psl.verification_status = 'Verified' AND psl.is_active = TRUE AND psl.academic_access = TRUE THEN
                COALESCE((
                  SELECT json_agg(ar_row)
                  FROM (
                    SELECT ar.id, ar.attendance_date AS "attendanceDate", ar.period_no AS "periodNo", ar.status,
                           sj.name AS "subjectName", sj.code AS "subjectCode",
                           ins.full_name AS "instructorName", rb.full_name AS "recordedByName",
                           (SELECT json_build_object('status', ae.status, 'text', ae.explanation_text)
                              FROM absence_explanation ae
                             WHERE ae.attendance_record_id = ar.id
                             ORDER BY ae.created_at DESC
                             LIMIT 1) AS explanation
                      FROM attendance_record ar
                      JOIN student_enrollment se ON se.id = ar.student_enrollment_id
                      LEFT JOIN subject sj ON sj.id = ar.subject_id
                      ${ATTENDANCE_INSTRUCTOR_JOINS}
                     WHERE se.student_id = s.id
                     ORDER BY ar.attendance_date DESC
                     LIMIT 60
                  ) ar_row
                ), '[]'::json)
              ELSE '[]'::json
            END AS attendance_rows,
            CASE
              WHEN psl.verification_status = 'Verified' AND psl.is_active = TRUE AND psl.academic_access = TRUE THEN
                (SELECT json_object_agg(t.status, t.n)
                   FROM (
                     SELECT ar.status, COUNT(*)::int AS n
                       FROM attendance_record ar
                      WHERE ar.student_enrollment_id = (
                        SELECT se2.id FROM student_enrollment se2
                         WHERE se2.student_id = s.id
                         ORDER BY (CASE WHEN se2.status = 'Active' THEN 0 ELSE 1 END), se2.enrolled_at DESC
                         LIMIT 1
                      )
                      GROUP BY ar.status
                   ) t)
              ELSE NULL
            END AS attendance_totals,
            CASE
              WHEN psl.verification_status = 'Verified' AND psl.is_active = TRUE AND psl.academic_access = TRUE THEN
                (
                  SELECT json_build_object(
                    'id', dic.id, 'studentEnrollmentId', dic.student_enrollment_id,
                    'cardSerial', dic.card_serial, 'qrTokenHash', dic.qr_token_hash, 'status', dic.status, 'issuedAt', dic.issued_at
                  )
                    FROM digital_id_card dic
                    JOIN student_enrollment se ON se.id = dic.student_enrollment_id
                   WHERE se.student_id = s.id AND dic.status = 'Active'
                   ORDER BY dic.issued_at DESC
                   LIMIT 1
                )
              ELSE NULL
            END AS digital_id_card,
            CASE
              WHEN psl.verification_status = 'Verified' AND psl.is_active = TRUE AND psl.financial_access = TRUE THEN
                COALESCE((
                  SELECT json_agg(inv_row)
                  FROM (
                    SELECT inv.id, inv.invoice_number AS "invoiceNumber",
                           inv.total_amount_etb::double precision AS "totalAmountEtb",
                           inv.status, inv.issued_at AS "issuedAt",
                           (CASE WHEN EXISTS (SELECT 1 FROM monthly_obligation mo WHERE mo.invoice_id = inv.id)
                                 THEN COALESCE((SELECT SUM(mo.amount_allocated) FROM monthly_obligation mo WHERE mo.invoice_id = inv.id), 0)
                                 ELSE COALESCE((SELECT SUM(pay.amount) FROM payment pay
                                                 WHERE pay.invoice_id = inv.id AND pay.status IN ('Verified', 'Allocated', 'Receipted')), 0)
                            END)::double precision AS "paidEtb",
                           (CASE WHEN EXISTS (SELECT 1 FROM monthly_obligation mo WHERE mo.invoice_id = inv.id)
                                 THEN (SELECT SUM(CASE WHEN mo.status = 'Adjusted' THEN 0 ELSE GREATEST(mo.amount_due - mo.amount_allocated, 0) END)
                                         FROM monthly_obligation mo WHERE mo.invoice_id = inv.id)
                                 WHEN inv.status = 'Paid' THEN 0
                                 ELSE GREATEST(inv.total_amount_etb - COALESCE((SELECT SUM(pay.amount) FROM payment pay
                                                 WHERE pay.invoice_id = inv.id AND pay.status IN ('Verified', 'Allocated', 'Receipted')), 0), 0)
                            END)::double precision AS "outstandingEtb"
                      FROM invoice inv
                      LEFT JOIN student_enrollment se ON se.id = inv.student_enrollment_id
                      LEFT JOIN returning_reenrollment_case rc ON rc.id = inv.returning_case_id
                     -- Enrollment invoices, and a returning student's re-enrollment invoice before the Registrar links it.
                     WHERE (se.student_id = s.id OR (inv.student_enrollment_id IS NULL AND rc.student_id = s.id))
                       AND inv.status <> 'Cancelled'
                     ORDER BY inv.issued_at DESC
                     LIMIT 100
                  ) inv_row
                ), '[]'::json)
              ELSE '[]'::json
            END AS invoices,
            CASE
              WHEN psl.verification_status = 'Verified' AND psl.is_active = TRUE AND psl.financial_access = TRUE THEN
                COALESCE((
                  SELECT json_agg(pay_row)
                  FROM (
                    SELECT pay.id, pay.amount::double precision AS amount, pay.provider,
                           pay.provider_reference AS "providerReference", pay.status,
                           rc.receipt_number AS "receiptNumber", rc.amount_etb::text AS "receiptAmount",
                           rc.issued_at AS "receiptIssuedAt", pay.created_at AS "createdAt"
                      FROM payment pay
                      LEFT JOIN receipt rc ON rc.payment_id = pay.id
                     WHERE pay.student_id = s.id
                     ORDER BY pay.created_at DESC
                     LIMIT 100
                  ) pay_row
                ), '[]'::json)
              ELSE '[]'::json
            END AS payments
          FROM g
          JOIN parent_student_link psl ON psl.guardian_id = g.id AND psl.is_active = TRUE
          JOIN student s ON s.id = psl.student_id
          JOIN person sp ON sp.id = s.person_id
          ORDER BY psl.is_primary DESC, psl.created_at ASC
        ),
        needed_cohorts AS (
          SELECT DISTINCT
            (rec->>'academicYear')::text AS academic_year,
            (rec->>'grade')::text AS grade,
            (rec->>'semester')::text AS semester
          FROM links l,
               json_array_elements(l.raw_academic_records) AS rec
        )
        SELECT
          (SELECT row_to_json(g) FROM g) AS guardian_json,
          COALESCE((SELECT json_agg(row_to_json(l)) FROM links l), '[]'::json) AS links_json,
          COALESCE((SELECT json_agg(json_build_object('id', ay.id, 'code', ay.code, 'name', ay.name)) FROM academic_year ay), '[]'::json) AS years_json,
          COALESCE((SELECT json_agg(json_build_object('id', gr.id, 'name', gr.name)) FROM grade gr), '[]'::json) AS grades_json,
          COALESCE((SELECT json_agg(json_build_object('id', sc.id, 'name', sc.name)) FROM section sc), '[]'::json) AS sections_json,
          COALESCE((SELECT json_agg(json_build_object('id', st.id, 'name', st.name)) FROM stream st), '[]'::json) AS streams_json,
          COALESCE((
            SELECT json_agg(an_row)
            FROM (
              SELECT id, title, body_sanitized AS "bodySanitized", audience_scope AS "audienceScope",
                     published_at AS "publishedAt", created_at AS "createdAt"
                FROM announcement a
               WHERE status = 'Published' AND ${readableBySql(session.personId, [ActorCode.ACT_12])}
               ORDER BY published_at DESC
               LIMIT 15
            ) an_row
          ), '[]'::json) AS announcements_json,
          COALESCE((
            SELECT json_agg(al_row)
            FROM (
              SELECT id, action, after_redacted AS "afterRedacted", created_at AS "createdAt"
                FROM audit_log
               WHERE actor_user_id = ${session.userId}::uuid
                 AND action IN ('GUARDIAN_ABSENCE_NOTE', 'GUARDIAN_PAYMENT_SLIP')
               ORDER BY created_at DESC
               LIMIT 30
            ) al_row
          ), '[]'::json) AS audit_actions_json,
          COALESCE((
            SELECT json_agg(dr_row)
            FROM (
              SELECT dr.id, dr.student_id AS "studentId", dr.doc_type AS "docType", dr.status, dr.created_at AS "createdAt",
                     dr.updated_at AS "updatedAt",
                     -- The text and the answer belong to the person who asked.
                     CASE WHEN dr.requested_by_user_id = ${session.userId}::uuid THEN dr.purpose END AS "message",
                     CASE WHEN dr.requested_by_user_id = ${session.userId}::uuid THEN dr.decision_note END AS "answer"
                FROM document_request dr
               WHERE dr.student_id IN (
                 SELECT l.student_id FROM links l WHERE l.verification_status = 'Verified'
               )
               ORDER BY dr.created_at DESC
               LIMIT 30
            ) dr_row
          ), '[]'::json) AS doc_requests_json,
          COALESCE((
            SELECT json_agg(cc_row)
            FROM (
              SELECT sar.academic_year AS "academicYear", sar.grade, sar.semester, COUNT(*)::int AS count
                FROM student_academic_record sar
                JOIN needed_cohorts nc
                  ON sar.academic_year = nc.academic_year
                 AND sar.grade = nc.grade
                 AND sar.semester = nc.semester
               GROUP BY sar.academic_year, sar.grade, sar.semester
            ) cc_row
          ), '[]'::json) AS cohort_counts_json,
          COALESCE((
            SELECT json_agg(cy_row)
            FROM (
              SELECT sar.academic_year AS "academicYear", sar.grade, sar.student_id AS "studentId",
                     sar.average_marks AS "averageMarks"
                FROM student_academic_record sar
               WHERE sar.semester IN ('Semester 1', 'Semester 2')
                 AND EXISTS (
                   SELECT 1 FROM needed_cohorts nc
                    WHERE nc.academic_year = sar.academic_year AND nc.grade = sar.grade
                 )
               LIMIT 1000
            ) cy_row
          ), '[]'::json) AS cohort_year_records_json,
          COALESCE((
            SELECT json_agg(n_row)
            FROM (
              SELECT n.id, n.title, n.body, n.category, n.student_context_id AS "studentContextId",
                     n.read_at AS "readAt", n.created_at AS "createdAt"
                FROM notification n
               WHERE n.recipient_user_id = ${session.userId}::uuid
               ORDER BY n.created_at DESC
               LIMIT 40
            ) n_row
          ), '[]'::json) AS db_notifications_json
      `;

    let [bundle] = await fetchBundle();
    if (!bundle?.guardian_json) {
      await this.prisma.guardian.create({
        data: { personId: session.personId, preferredChannel: 'EMAIL' },
      });
      [bundle] = await fetchBundle();
    }

    const g = bundle?.guardian_json || {};
    const years: any[] = Array.isArray(bundle?.years_json) ? bundle.years_json : [];
    const grades: any[] = Array.isArray(bundle?.grades_json) ? bundle.grades_json : [];
    const sections: any[] = Array.isArray(bundle?.sections_json) ? bundle.sections_json : [];
    const streams: any[] = Array.isArray(bundle?.streams_json) ? bundle.streams_json : [];
    const announcements: any[] = Array.isArray(bundle?.announcements_json) ? bundle.announcements_json : [];
    const guardianAuditActions: any[] = Array.isArray(bundle?.audit_actions_json) ? bundle.audit_actions_json : [];
    const docRequests: any[] = Array.isArray(bundle?.doc_requests_json) ? bundle.doc_requests_json : [];
    const dbNotifications: any[] = Array.isArray(bundle?.db_notifications_json) ? bundle.db_notifications_json : [];
    const links: any[] = Array.isArray(bundle?.links_json) ? bundle.links_json : [];

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const gradeMap = new Map(grades.map((gr) => [gr.id, gr]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const streamMap = new Map(streams.map((st) => [st.id, st]));

    const cohortCounts = new Map<string, number>();
    for (const c of Array.isArray(bundle?.cohort_counts_json) ? bundle.cohort_counts_json : []) {
      cohortCounts.set(`${c.academicYear}||${c.grade}||${c.semester}`, Number(c.count ?? 0));
    }
    const allCohortYearRecords = Array.isArray(bundle?.cohort_year_records_json)
      ? bundle.cohort_year_records_json
      : [];

    const wards = await Promise.all(
      links.map(async (link) => {
        const enrollments: any[] = Array.isArray(link.enrollments) ? link.enrollments : [];
        const activeEnr = enrollments.find((e) => e.status === 'Active') || enrollments[0] || null;
        const ay = activeEnr ? yearMap.get(activeEnr.academicYearId) : null;
        const gradeObj = activeEnr ? gradeMap.get(activeEnr.gradeId) : null;
        const sectionObj = activeEnr?.sectionId ? sectionMap.get(activeEnr.sectionId) : null;
        const streamObj = activeEnr?.streamId ? streamMap.get(activeEnr.streamId) : null;

        const isVerified = link.verification_status === 'Verified' && Boolean(link.is_active);
        const canViewAcademic = isVerified && Boolean(link.academic_access);
        const canViewFinance = isVerified && Boolean(link.financial_access);
        const canViewNotifications = isVerified && Boolean(link.notification_access);

        let academicHistory: any[] = [];
        if (canViewAcademic && this.academicRecords) {
          const historyRes = await (this.academicRecords as any)
            .getStudentAcademicHistory(link.student_id, session, {
              student: {
                id: link.student_id,
                studentCode: link.student_code,
                person: { firstName: link.first_name, middleName: link.middle_name, lastName: link.last_name },
                enrollments,
              },
              rawRecords: Array.isArray(link.raw_academic_records) ? link.raw_academic_records : [],
              years,
              grades,
              sections,
              streams,
              cohortCounts,
              allCohortYearRecords,
              authorized: true,
            })
            .catch(() => null);
          academicHistory = historyRes?.groupedYears || [];
        }

        const enrolledSubjects = canViewAcademic && Array.isArray(link.course_regs) ? link.course_regs : [];
        const attendance = canViewAcademic
          ? (Array.isArray(link.attendance_rows) ? link.attendance_rows : []).map((a: any) => ({
            id: a.id,
            attendanceDate: String(a.attendanceDate).slice(0, 10),
            periodNo: a.periodNo ?? null,
            status: a.status,
            subjectName: a.subjectName ?? null,
            subjectCode: a.subjectCode ?? null,
            instructorName: a.instructorName ?? null,
            recordedByName: a.recordedByName ?? null,
            explanationSubmitted: Boolean(a.explanation),
            explanationStatus: a.explanation?.status ?? null,
            explanationText: a.explanation?.text ?? null,
          }))
          : [];
        const digitalIdCard = canViewAcademic ? withVerifyUrl(link.digital_id_card) : null;
        const enrollmentsList = canViewAcademic
          ? enrollments.map((e) => ({
            id: e.id,
            academicYearId: e.academicYearId,
            academicYear: yearMap.get(e.academicYearId)?.name || '',
            gradeName: gradeMap.get(e.gradeId)?.name || '',
            sectionName: e.sectionId ? sectionMap.get(e.sectionId)?.name || null : null,
            streamName: e.streamId ? streamMap.get(e.streamId)?.name || null : null,
            status: e.status,
          }))
          : [];

        const invoices: any[] = canViewFinance && Array.isArray(link.invoices) ? link.invoices : [];
        const payments: any[] = canViewFinance && Array.isArray(link.payments)
          ? link.payments.map(({ receiptAmount, receiptIssuedAt, ...p }: any) => ({
            ...p,
            receiptVerifyUrl: p.receiptNumber
              ? receiptVerifyPath({ receiptNumber: p.receiptNumber, paymentId: p.id, amountEtb: receiptAmount, issuedAt: receiptIssuedAt })
              : null,
          }))
          : [];
        const totalInvoicedEtb = invoices.reduce((sum, i) => sum + Number(i.totalAmountEtb || 0), 0);
        const settledPaymentsEtb = payments
          .filter((p) => ['Verified', 'Allocated', 'Receipted', 'Completed', 'Settled', 'Paid'].includes(p.status))
          .reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const allocatedEtb = invoices.reduce((sum, i) => sum + Number(i.paidEtb || 0), 0);
        const totalPaidEtb = Math.round((invoices.length ? allocatedEtb : settledPaymentsEtb) * 100) / 100;
        const outstandingFromLedgerEtb =
          Math.round(
            invoices.reduce(
              (sum, i) => sum + (i.outstandingEtb === null || i.outstandingEtb === undefined ? Math.max(0, Number(i.totalAmountEtb || 0) - Number(i.paidEtb || 0)) : Number(i.outstandingEtb)),
              0,
            ) * 100,
          ) / 100;

        const standing = await this.wardStanding(canViewAcademic ? activeEnr : null);
        const cumulativeAverage = standing.average;
        const cohortRankLabel = standing.rankLabel;

        return {
          linkId: link.link_id,
          studentId: link.student_id,
          studentCode: link.student_code,
          fullName: this.formatPersonName({
            firstName: link.first_name,
            middleName: link.middle_name,
            lastName: link.last_name,
          }),
          firstName: link.first_name,
          lastName: link.last_name,
          gender: link.gender,
          lifecycleStatus: link.current_lifecycle_status,
          relationshipType: link.relationship_type,
          isPrimary: Boolean(link.is_primary),
          verificationStatus: link.verification_status,
          academicAccess: canViewAcademic,
          financialAccess: canViewFinance,
          notificationAccess: canViewNotifications,
          accessRestricted: !isVerified,
          remarks: link.remarks,
          rejectionReason: link.rejection_reason,
          legalDocumentFileId: link.legal_document_file_id,
          academicYear: ay?.name || ay?.code || '',
          grade: gradeObj?.name || 'Enrolled',
          section: sectionObj?.name || 'Pending Placement',
          stream: streamObj?.name || 'General Curriculum',
          enrollments: enrollmentsList,
          enrolledSubjects,
          academicHistory,
          digitalIdCard,
          cumulativeAverage,
          averageLabel: standing.label,
          cohortRankLabel,
          attendance,
          // The whole year; the list above holds the newest 60 sessions.
          attendanceSummary: summarizeAttendance(canViewAcademic ? link.attendance_totals : null),
          finance: {
            invoices,
            payments,
            totalInvoicedEtb,
            totalPaidEtb,
            outstandingBalanceEtb: outstandingFromLedgerEtb,
          },
        };
      }),
    );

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

    const notifications = this.buildGuardianNotifications(wards, dbNotifications, activeWard);

    return {
      success: true,
      guardian: {
        id: g.id,
        fullName: this.formatPersonName({
          firstName: g.first_name,
          middleName: g.middle_name,
          lastName: g.last_name,
        }),
        firstName: g.first_name,
        lastName: g.last_name,
        email: g.account_email || g.primary_email || '',
        phone: g.primary_phone || '',
        nationalId: g.national_id || '',
        address: g.address || '',
        occupation: g.occupation || '',
        preferredChannel: g.preferred_channel,
        defaultRelationship: g.default_relationship || 'LegalGuardian',
        username: g.username || '',
        accountStatus: g.account_status || 'Unknown',
        mustChangePassword: Boolean(g.must_change_password),
        activatedAt: g.activated_at || null,
      },
      wards,
      activeWard,
      announcements,
      notifications,
      requests: [
        ...docRequests.map((d) => ({
          id: d.id,
          ticketNumber: String(d.id).slice(0, 8).toUpperCase(),
          studentId: d.studentId,
          category: d.docType,
          details: d.message ? { subject: d.docType, message: d.message } : undefined,
          answer: d.answer ?? null,
          status: d.status,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt ?? d.createdAt,
        })),
        ...guardianAuditActions.map((a) => ({
          id: a.id,
          ticketNumber: `GRD-${String(a.id).slice(0, 6).toUpperCase()}`,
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
    if (body.actionType === 'PAYMENT_SLIP' && !link.financialAccess) {
      throw Errors.forbidden('Financial access for this student has not been granted.', 'FINANCIAL_ACCESS_REQUIRED');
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
      // Same table as academic document requests (Registrar "Academic Requests" docket); the message is kept
      // as the request's purpose so the Registrar can read and answer it there.
      // A subject that names a document type stays a question: documents are asked for, and paid, in Academic Requests.
      const asked = (body.subject || '').trim().slice(0, 60);
      const subject = !asked || isAcademicDocumentType(asked) ? 'GuardianInquiry' : asked;
      const message = (body.message || '').trim().slice(0, 2000) || null;
      await this.prisma.$executeRaw`
        INSERT INTO document_request (id, student_id, requested_by_user_id, doc_type, status, purpose, created_at, updated_at)
        VALUES (gen_random_uuid(), ${link.studentId}::uuid, ${session.userId}::uuid, ${subject}, 'Submitted', ${message},
                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`;
    }

    this.publishSync('GUARDIAN_ACTION_SUBMITTED', link.studentId);
    return {
      success: true,
      referenceId: `GRD-${Date.now()}`,
      status: 'Submitted',
    };
  }
}
