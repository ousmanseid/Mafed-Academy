import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { AccountService } from '../auth/account.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { SystemHealthService } from '../health/system-health.service.js';
import { StaffProfileService } from '../staff/staff-profile.service.js';
import type { SmisSession } from '../auth/session.service.js';

const PRIVILEGED_RECOVERY_BLOCKED_ACTORS = new Set<string>([
  ActorCode.ACT_01,
  ActorCode.ACT_03,
  ActorCode.ACT_16,
]);

@Injectable()
export class ItSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accountService: AccountService,
    private readonly mailer: IamMailerService,
    private readonly health: SystemHealthService,
    private readonly staffProfile: StaffProfileService,
  ) {}

  async getOverview() {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const staleCutoff = new Date(Date.now() - 30 * 60_000);
      const now = new Date();
      const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT
          (SELECT COUNT(*)::int FROM support_ticket) AS "totalTickets",
          (SELECT COUNT(*)::int FROM support_ticket WHERE status IN ('Open', 'InProgress')) AS "openTickets",
          (SELECT COUNT(*)::int FROM support_ticket WHERE status = 'EscalatedToSuperAdmin') AS "escalatedTickets",
          (SELECT COUNT(*)::int FROM support_ticket WHERE status IN ('Resolved', 'Closed')) AS "resolvedTickets",
          (SELECT COUNT(*)::int FROM it_workstation) AS "totalWorkstations",
          (SELECT COUNT(*)::int FROM it_workstation WHERE status = 'Online') AS "onlineWorkstations",
          (SELECT COUNT(*)::int FROM it_workstation WHERE status = 'Maintenance') AS "maintenanceWorkstations",
          (SELECT COUNT(*)::int FROM it_workstation WHERE status = 'Offline') AS "offlineWorkstations",
          (SELECT COUNT(*)::int FROM network_access_point) AS "totalNodes",
          (SELECT COUNT(*)::int FROM network_access_point WHERE status IN ('Operational', 'Online')) AS "operationalNodes",
          (SELECT COUNT(*)::int FROM network_access_point WHERE status IN ('Degraded', 'Down', 'Offline')) AS "degradedNodes",
          (SELECT COUNT(*)::int FROM hardware_asset) AS "totalHardware",
          (SELECT COUNT(*)::int FROM software_license) AS "totalLicenses",
          (SELECT COUNT(*)::int FROM software_license WHERE expires_at IS NOT NULL AND expires_at <= NOW() + INTERVAL '30 days') AS "expiringLicenses",
          (SELECT COUNT(*)::int FROM session WHERE revoked_at IS NULL AND expires_at > ${now} AND last_activity_at > ${staleCutoff}) AS "activeSessions",
          (SELECT COUNT(*)::int FROM user_account WHERE status = 'Locked' OR failed_login_count >= 3 OR locked_until > ${now}) AS "lockedAccounts",
          (SELECT COUNT(*)::int FROM user_account WHERE status = 'PendingActivation' OR must_change_password = TRUE) AS "pendingActivations",
          (SELECT COUNT(*)::int FROM outbox_event WHERE status = 'Pending') AS "pendingOutbox",
          (SELECT COUNT(*)::int FROM audit_log) AS "auditLogsCount",
          1 AS "dbOk"
      `;
      if (row && 'dbOk' in row) {
        return {
          health: {
            database: 'Healthy',
            smtpConfigured: this.mailer.isConfigured(),
            outboxPending: Number(row.pendingOutbox ?? 0),
            auditLogsCount: Number(row.auditLogsCount ?? 0),
          },
          tickets: {
            total: Number(row.totalTickets ?? 0),
            open: Number(row.openTickets ?? 0),
            escalated: Number(row.escalatedTickets ?? 0),
            resolved: Number(row.resolvedTickets ?? 0),
          },
          workstations: {
            total: Number(row.totalWorkstations ?? 0),
            online: Number(row.onlineWorkstations ?? 0),
            maintenance: Number(row.maintenanceWorkstations ?? 0),
            offline: Number(row.offlineWorkstations ?? 0),
          },
          network: {
            totalNodes: Number(row.totalNodes ?? 0),
            operational: Number(row.operationalNodes ?? 0),
            degradedOrOffline: Number(row.degradedNodes ?? 0),
          },
          inventory: {
            hardwareCount: Number(row.totalHardware ?? 0),
            softwareLicenseCount: Number(row.totalLicenses ?? 0),
            expiringLicenses: Number(row.expiringLicenses ?? 0),
          },
          security: {
            activeSessions: Number(row.activeSessions ?? 0),
            lockedOrAtRiskAccounts: Number(row.lockedAccounts ?? 0),
            pendingActivations: Number(row.pendingActivations ?? 0),
          },
        };
      }
    }

    const [
      tickets,
      workstations,
      accessPoints,
      hardware,
      licenses,
      readiness,
      activeSessionsCount,
      lockedAccountsCount,
    ] = await Promise.all([
      this.prisma.supportTicket.findMany({ orderBy: { updatedAt: 'desc' } }),
      this.prisma.itWorkstation.findMany(),
      this.prisma.networkAccessPoint.findMany(),
      this.prisma.hardwareAsset.findMany(),
      this.prisma.softwareLicense.findMany(),
      this.health.getReadiness(),
      this.prisma.session.count({
        where: { revokedAt: null, expiresAt: { gt: new Date() } },
      }),
      this.prisma.userAccount.count({ where: { status: 'Locked' } }),
    ]);

    return {
      metrics: {
        openTicketsCount: tickets.filter((t) => ['Open', 'InProgress'].includes(t.status)).length,
        escalatedTicketsCount: tickets.filter((t) => t.status === 'EscalatedToSuperAdmin').length,
        totalTicketsCount: tickets.length,
        onlineWorkstationsCount: workstations.filter((w) => w.status === 'Online').length,
        totalWorkstationsCount: workstations.length,
        operationalApsCount: accessPoints.filter((a) => a.status === 'Operational').length,
        totalApsCount: accessPoints.length,
        hardwareAssetsCount: hardware.length,
        softwareLicensesCount: licenses.length,
        activeSessionsCount,
        lockedAccountsCount,
        dbStatus: readiness.status,
      },
      recentTickets: tickets.slice(0, 5),
      readiness,
    };
  }

  async listTickets() {
    const tickets = await this.prisma.supportTicket.findMany({
      orderBy: { createdAt: 'desc' },
    });
    const userIds = [
      ...new Set(
        tickets
          .flatMap((t) => [t.requesterUserId, t.assignedItUserId])
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const users =
      userIds.length > 0
        ? await this.prisma.userAccount.findMany({
            where: { id: { in: userIds } },
            include: { person: true },
          })
        : [];
    const userMap = new Map(
      users.map((u) => [
        u.id,
        `${u.person.firstName} ${u.person.lastName}`.trim() || u.username,
      ]),
    );

    return tickets.map((t) => ({
      id: t.id,
      ticketCode: t.ticketCode,
      category: t.category,
      status: t.status,
      summary: t.summary,
      requesterName: userMap.get(t.requesterUserId) || t.requesterUserId,
      assigneeName: t.assignedItUserId ? userMap.get(t.assignedItUserId) || t.assignedItUserId : null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));
  }

  async createTicket(
    dto: { category: string; summary: string },
    session: SmisSession,
  ) {
    if (!dto.summary || dto.summary.trim().length < 5) {
      throw Errors.validation('Ticket summary must be at least 5 characters.');
    }
    const count = await this.prisma.supportTicket.count();
    const ticketCode = `TKT-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
    const created = await this.prisma.supportTicket.create({
      data: {
        ticketCode,
        requesterUserId: session.userId,
        assignedItUserId: session.actorCode === ActorCode.ACT_14 ? session.userId : null,
        category: dto.category?.trim() || 'Hardware',
        status: 'Open',
        summary: dto.summary.trim(),
      },
    });

    await this.audit.log({
      entityType: 'SupportTicket',
      entityId: created.id,
      eventCategory: 'IT_SUPPORT',
      action: 'SUPPORT_TICKET_CREATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { ticketCode, category: created.category },
    });

    try {
      const reqUser = await this.prisma.userAccount.findUnique({
        where: { id: session.userId },
        include: { person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
      });
      const toEmail = (reqUser?.email || reqUser?.person?.primaryEmail || '').trim();
      if (toEmail) {
        const name = `${reqUser?.person?.firstName ?? ''} ${reqUser?.person?.lastName ?? ''}`.trim() || reqUser?.username || 'User';
        await this.mailer.sendSupportTicketEmail({
          toEmail,
          recipientName: name,
          ticketCode,
          status: 'Open',
          summary: created.summary,
        });
      }
    } catch {}

    return created;
  }

  async updateTicketStatus(
    id: string,
    dto: { status: 'Open' | 'InProgress' | 'EscalatedToSuperAdmin' | 'Resolved' | 'Closed'; assignToSelf?: boolean },
    session: SmisSession,
  ) {
    const allowed = ['Open', 'InProgress', 'EscalatedToSuperAdmin', 'Resolved', 'Closed'];
    if (!allowed.includes(dto.status)) {
      throw Errors.validation(`Invalid support ticket status '${dto.status}'.`);
    }
    const existing = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound(`Ticket ${id} not found.`);

    const updated = await this.prisma.supportTicket.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.assignToSelf || !existing.assignedItUserId
          ? { assignedItUserId: session.userId }
          : {}),
      },
    });

    await this.audit.log({
      entityType: 'SupportTicket',
      entityId: id,
      eventCategory: 'IT_SUPPORT',
      action: 'SUPPORT_TICKET_UPDATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      beforeState: { status: existing.status },
      afterState: { status: dto.status },
    });

    try {
      const reqUser = await this.prisma.userAccount.findUnique({
        where: { id: existing.requesterUserId },
        include: { person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
      });
      const toEmail = (reqUser?.email || reqUser?.person?.primaryEmail || '').trim();
      if (toEmail) {
        const name = `${reqUser?.person?.firstName ?? ''} ${reqUser?.person?.lastName ?? ''}`.trim() || reqUser?.username || 'User';
        await this.mailer.sendSupportTicketEmail({
          toEmail,
          recipientName: name,
          ticketCode: existing.ticketCode,
          status: dto.status,
          summary: existing.summary,
        });
      }
    } catch {}

    return updated;
  }

  async listWorkstations() {
    return await this.prisma.itWorkstation.findMany({ orderBy: { assetTag: 'asc' } });
  }

  async registerWorkstation(dto: {
    assetTag: string;
    hostname: string;
    labOrLocation: string;
    osVersion: string;
    ipAddress?: string;
    status?: string;
  }, session: SmisSession) {
    if (!dto.assetTag?.trim() || !dto.hostname?.trim() || !dto.labOrLocation?.trim()) {
      throw Errors.validation('Asset tag, hostname, and lab/location are required.');
    }

    const created = await this.prisma.itWorkstation.create({
      data: {
        assetTag: dto.assetTag.trim().toUpperCase(),
        hostname: dto.hostname.trim(),
        labOrLocation: dto.labOrLocation.trim(),
        osVersion: dto.osVersion?.trim() || 'Ubuntu 24.04 LTS',
        ipAddress: dto.ipAddress?.trim() || null,
        status: ['Online', 'Maintenance', 'Offline', 'Decommissioned'].includes(dto.status || '')
          ? dto.status!
          : 'Online',
      },
    });

    await this.audit.log({
      entityType: 'ItWorkstation',
      entityId: created.id,
      eventCategory: 'IT_SUPPORT',
      action: 'WORKSTATION_REGISTERED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { assetTag: created.assetTag, labOrLocation: created.labOrLocation },
    });

    return created;
  }

  async updateWorkstationStatus(id: string, status: string, session: SmisSession) {
    if (!['Online', 'Maintenance', 'Offline', 'Decommissioned'].includes(status)) {
      throw Errors.validation(`Invalid workstation status '${status}'.`);
    }
    const existing = await this.prisma.itWorkstation.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound(`Workstation ${id} not found.`);

    const updated = await this.prisma.itWorkstation.update({
      where: { id },
      data: { status, lastSeenAt: new Date() },
    });

    await this.audit.log({
      entityType: 'ItWorkstation',
      entityId: id,
      eventCategory: 'IT_SUPPORT',
      action: 'WORKSTATION_STATUS_UPDATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      beforeState: { status: existing.status },
      afterState: { status },
    });

    return updated;
  }

  async listNetworkAps() {
    return await this.prisma.networkAccessPoint.findMany({ orderBy: { apCode: 'asc' } });
  }

  async upsertNetworkAp(dto: {
    apCode: string;
    ssid: string;
    location: string;
    vlanTag?: string;
    ipAddress?: string;
    status?: string;
    connectedClientsCount?: number;
    latencyMs?: number;
  }, session: SmisSession) {
    if (!dto.apCode?.trim() || !dto.location?.trim()) {
      throw Errors.validation('AP code and campus location are required.');
    }

    const apCode = dto.apCode.trim().toUpperCase();
    const record = await this.prisma.networkAccessPoint.upsert({
      where: { apCode },
      update: {
        ssid: dto.ssid?.trim() || 'MAFED-CAMPUS',
        location: dto.location.trim(),
        vlanTag: dto.vlanTag?.trim() || null,
        ipAddress: dto.ipAddress?.trim() || null,
        status: ['Operational', 'Degraded', 'Offline'].includes(dto.status || '')
          ? dto.status!
          : 'Operational',
        connectedClientsCount: Math.max(0, Number(dto.connectedClientsCount ?? 0)),
        latencyMs: dto.latencyMs !== undefined ? Math.max(0, Number(dto.latencyMs)) : null,
      },
      create: {
        apCode,
        ssid: dto.ssid?.trim() || 'MAFED-CAMPUS',
        location: dto.location.trim(),
        vlanTag: dto.vlanTag?.trim() || null,
        ipAddress: dto.ipAddress?.trim() || null,
        status: ['Operational', 'Degraded', 'Offline'].includes(dto.status || '')
          ? dto.status!
          : 'Operational',
        connectedClientsCount: Math.max(0, Number(dto.connectedClientsCount ?? 0)),
        latencyMs: dto.latencyMs !== undefined ? Math.max(0, Number(dto.latencyMs)) : null,
      },
    });

    await this.audit.log({
      entityType: 'NetworkAccessPoint',
      entityId: record.id,
      eventCategory: 'IT_SUPPORT',
      action: 'NETWORK_AP_UPSERTED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { apCode, status: record.status, location: record.location },
    });

    return record;
  }

  async listHardwareAssets() {
    return await this.prisma.hardwareAsset.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async createHardwareAsset(dto: {
    serialNumber: string;
    assetType: string;
    modelName: string;
    assignedLocationOrUser?: string;
    warrantyUntil?: string;
    status?: string;
  }, session: SmisSession) {
    if (!dto.serialNumber?.trim() || !dto.modelName?.trim()) {
      throw Errors.validation('Serial number and model name are required.');
    }

    const created = await this.prisma.hardwareAsset.create({
      data: {
        serialNumber: dto.serialNumber.trim().toUpperCase(),
        assetType: dto.assetType?.trim() || 'Desktop',
        modelName: dto.modelName.trim(),
        assignedLocationOrUser: dto.assignedLocationOrUser?.trim() || null,
        warrantyUntil: dto.warrantyUntil ? new Date(dto.warrantyUntil) : null,
        status: ['Active', 'InRepair', 'Retired'].includes(dto.status || '')
          ? dto.status!
          : 'Active',
      },
    });

    await this.audit.log({
      entityType: 'HardwareAsset',
      entityId: created.id,
      eventCategory: 'IT_SUPPORT',
      action: 'HARDWARE_ASSET_REGISTERED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { serialNumber: created.serialNumber, modelName: created.modelName },
    });

    return created;
  }

  async listSoftwareLicenses() {
    return await this.prisma.softwareLicense.findMany({ orderBy: { productName: 'asc' } });
  }

  async createSoftwareLicense(dto: {
    productName: string;
    vendor: string;
    licenseType: string;
    seatsTotal: number;
    seatsAssigned?: number;
    expiresAt?: string;
  }, session: SmisSession) {
    if (!dto.productName?.trim() || !dto.vendor?.trim()) {
      throw Errors.validation('Product name and vendor are required.');
    }
    const seatsTotal = Math.max(1, Number(dto.seatsTotal || 1));
    const seatsAssigned = Math.min(seatsTotal, Math.max(0, Number(dto.seatsAssigned ?? 0)));

    const created = await this.prisma.softwareLicense.create({
      data: {
        productName: dto.productName.trim(),
        vendor: dto.vendor.trim(),
        licenseType: ['Site', 'Seat', 'Subscription'].includes(dto.licenseType || '')
          ? dto.licenseType
          : 'Seat',
        seatsTotal,
        seatsAssigned,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        status: 'Active',
      },
    });

    await this.audit.log({
      entityType: 'SoftwareLicense',
      entityId: created.id,
      eventCategory: 'IT_SUPPORT',
      action: 'SOFTWARE_LICENSE_ADDED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { productName: created.productName, seatsTotal },
    });

    return created;
  }

  async listRecoverableAccounts() {
    const users = await this.prisma.userAccount.findMany({
      include: {
        person: true,
        userRoles: { where: { revokedAt: null }, include: { role: true } },
      },
      orderBy: { username: 'asc' },
    });

    return users.map((u) => {
      const roleCodes = u.userRoles.map((ur) => ur.role.code);
      const isPrivilegedProtected = roleCodes.some((c) => PRIVILEGED_RECOVERY_BLOCKED_ACTORS.has(c));
      return {
        id: u.id,
        username: u.username,
        fullName: `${u.person.firstName} ${u.person.lastName}`.trim(),
        email: u.email || u.person.primaryEmail || '',
        status: u.status,
        roleCodes,
        roleName: u.userRoles[0]?.role.name || 'Institutional Account',
        failedLoginAttempts: u.failedLoginCount,
        mustChangePassword: u.mustChangePassword,
        isPrivilegedProtected: u.isProtected || isPrivilegedProtected,
      };
    });
  }

  /**
   * Supervised Password / Recovery Dispatch (SC-05 / BR-030)
   * Blocks IT Support (ACT-14) from recovering SuperAdmin/Director/Auditor accounts.
   * Never exposes or generates plaintext passwords.
   */
  async issueSupervisedRecoveryLink(
    targetUserId: string,
    session: SmisSession,
    ipAddress?: string,
  ) {
    if (!targetUserId) {
      throw Errors.validation('Target userId is required.');
    }

    const user = await this.prisma.userAccount.findUnique({
      where: { id: targetUserId },
      include: {
        person: true,
        userRoles: { where: { revokedAt: null }, include: { role: true } },
      },
    });
    if (!user) throw Errors.notFound(`User account ${targetUserId} not found.`);

    const roleCodes = user.userRoles.map((ur) => ur.role.code);
    if (
      session.actorCode === ActorCode.ACT_14 &&
      (user.isProtected || roleCodes.some((code) => PRIVILEGED_RECOVERY_BLOCKED_ACTORS.has(code)))
    ) {
      throw Errors.forbidden(
        'SC-05 / BR-030 Separation of Duties: IT Support cannot issue password resets for Super Admin, Director, or Auditor accounts. Escalate to Super Admin.',
        'PRIVILEGED_ACCOUNT_RECOVERY_BLOCKED',
      );
    }

    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(24);
    const fullName = `${user.person.firstName} ${user.person.lastName}`.trim() || user.username;
    const targetEmail = user.email || user.person.primaryEmail || '';

    await this.prisma.$transaction(async (tx) => {
      // Invalidate any unconsumed previous recovery tokens for this user
      await tx.activationToken.updateMany({
        where: { userId: user.id, purpose: 'Recovery', consumedAt: null },
        data: { consumedAt: new Date() },
      });

      await tx.activationToken.create({
        data: {
          userId: user.id,
          purpose: 'Recovery',
          tokenHash,
          channel: targetEmail ? 'Email' : 'Manual',
          expiresAt,
        },
      });

      await tx.userAccount.update({
        where: { id: user.id },
        data: {
          mustChangePassword: true,
          failedLoginCount: 0,
          ...(user.status === 'Locked' ? { status: 'Active', lockedUntil: null } : {}),
        },
      });

      await this.audit.log(
        {
          entityType: 'UserAccount',
          entityId: user.id,
          eventCategory: 'SECURITY',
          action: 'IT_SUPERVISED_RECOVERY_ISSUED',
          actorUserId: session.userId,
          actorCode: session.actorCode,
          ...(ipAddress ? { ipAddress } : {}),
          afterState: {
            targetUsername: user.username,
            expiresAt: expiresAt.toISOString(),
            channel: targetEmail ? 'Email' : 'Manual',
          },
        },
        tx,
      );
    });

    const mailResult = targetEmail
      ? await this.mailer.sendActivationInvite({
          toEmail: targetEmail,
          fullName,
          username: user.username,
          roleTitle: user.userRoles[0]?.role.name || 'SMIS User',
          activationToken: rawToken,
          expiresAt,
          purpose: 'Recovery',
        })
      : { sent: false, status: 'SMTP_NOT_CONFIGURED' as const, error: 'User has no email on file.' };

    return {
      userId: user.id,
      username: user.username,
      expiresAt: expiresAt.toISOString(),
      emailDeliveryStatus: mailResult.status,
      deliveryMessage: mailResult.sent
        ? `Secure one-time reset link sent to ${targetEmail}.`
        : mailResult.error || 'One-time reset token provisioned (SMTP not configured).',
    };
  }

  async getTelemetry() {
    const [readiness, activeSessionsCount, outboxPending, outboxDeadLetter, totalAuditLogs] =
      await Promise.all([
        this.health.getReadiness(),
        this.prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
        this.prisma.outboxEvent.count({ where: { status: 'Pending' } }),
        this.prisma.outboxEvent.count({ where: { status: 'DeadLetter' } }),
        this.prisma.auditLog.count(),
      ]);

    const mem = process.memoryUsage();
    return {
      readiness,
      runtime: {
        nodeVersion: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
        rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      },
      database: {
        activeSessionsCount,
        outboxPendingCount: outboxPending,
        outboxDeadLetterCount: outboxDeadLetter,
        totalAuditLogsCount: totalAuditLogs,
        smtpConfigured: this.mailer.isConfigured(),
      },
      collectedAt: new Date().toISOString(),
    };
  }

  async getProfile(session: SmisSession) {
    return await this.staffProfile.getMyProfile(session.userId, session.personId);
  }

  async updateContact(
    dto: { phone?: string; officeLocation?: string },
    session: SmisSession,
  ) {
    return await this.staffProfile.updateMyContact(
      session.userId,
      session.personId,
      dto,
      session.actorCode,
    );
  }
}
