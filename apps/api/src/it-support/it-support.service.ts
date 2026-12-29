import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { AccountService } from '../auth/account.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { SystemHealthService } from '../health/system-health.service.js';
import { StaffProfileService } from '../staff/staff-profile.service.js';
import { SessionService, type SmisSession } from '../auth/session.service.js';

const PRIVILEGED_RECOVERY_BLOCKED_ACTORS = new Set<string>([
  ActorCode.ACT_01,
  ActorCode.ACT_03,
]);

const ACCOUNT_STATUSES = ['PendingActivation', 'Active', 'Locked', 'Suspended', 'Restricted', 'Archived'];

@Injectable()
export class ItSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accountService: AccountService,
    private readonly mailer: IamMailerService,
    private readonly health: SystemHealthService,
    private readonly staffProfile: StaffProfileService,
    @Optional() private readonly sessionService?: SessionService,
  ) {}

  async getOverview() {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const staleCutoff = new Date(Date.now() - 30 * 60_000);
      const now = new Date();
      const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
        WITH ticket_stats AS (
          SELECT
            COUNT(*)::int AS total_tickets,
            COUNT(*) FILTER (WHERE status IN ('Open', 'InProgress'))::int AS open_tickets,
            COUNT(*) FILTER (WHERE status = 'EscalatedToSuperAdmin')::int AS escalated_tickets,
            COUNT(*) FILTER (WHERE status IN ('Resolved', 'Closed'))::int AS resolved_tickets
          FROM support_ticket
        ),
        ws_stats AS (
          SELECT
            COUNT(*)::int AS total_ws,
            COUNT(*) FILTER (WHERE status = 'Online')::int AS online_ws,
            COUNT(*) FILTER (WHERE status = 'Maintenance')::int AS maintenance_ws,
            COUNT(*) FILTER (WHERE status = 'Offline')::int AS offline_ws
          FROM it_workstation
        ),
        ap_stats AS (
          SELECT
            COUNT(*)::int AS total_nodes,
            COUNT(*) FILTER (WHERE status IN ('Operational', 'Online'))::int AS operational_nodes,
            COUNT(*) FILTER (WHERE status IN ('Degraded', 'Down', 'Offline'))::int AS degraded_nodes
          FROM network_access_point
        ),
        user_stats AS (
          SELECT
            COUNT(*) FILTER (WHERE status = 'Locked' OR locked_until > ${now})::int AS locked_accounts,
            COUNT(*) FILTER (WHERE status = 'PendingActivation' OR must_change_password = TRUE)::int AS pending_activations
          FROM user_account
        )
        SELECT
          ts.*, ws.*, ap.*, us.*,
          (SELECT COUNT(*)::int FROM hardware_asset) AS "totalHardware",
          (SELECT COUNT(*)::int FROM software_license) AS "totalLicenses",
          (SELECT COUNT(*)::int FROM software_license WHERE expires_at IS NOT NULL AND expires_at <= NOW() + INTERVAL '30 days') AS "expiringLicenses",
          (SELECT COUNT(*)::int FROM session WHERE revoked_at IS NULL AND expires_at > ${now} AND last_activity_at > ${staleCutoff}) AS "activeSessions",
          (SELECT COUNT(*)::int FROM outbox_event WHERE status = 'Pending') AS "pendingOutbox",
          (SELECT COUNT(*)::int FROM audit_log) AS "auditLogsCount",
          COALESCE((
            SELECT json_agg(row_to_json(rt))
            FROM (
              SELECT id, ticket_code AS "ticketCode", requester_user_id AS "requesterUserId",
                     assigned_it_user_id AS "assignedItUserId", category, status, summary,
                     created_at AS "createdAt", updated_at AS "updatedAt"
              FROM support_ticket
              ORDER BY updated_at DESC
              LIMIT 5
            ) rt
          ), '[]'::json) AS "recentTicketsJson",
          1 AS "dbOk"
        FROM ticket_stats ts, ws_stats ws, ap_stats ap, user_stats us
      `;
      if (row && 'dbOk' in row) {
        const totalTickets = Number(row.total_tickets ?? 0);
        const openTickets = Number(row.open_tickets ?? 0);
        const escalatedTickets = Number(row.escalated_tickets ?? 0);
        const resolvedTickets = Number(row.resolved_tickets ?? 0);
        const totalWs = Number(row.total_ws ?? 0);
        const onlineWs = Number(row.online_ws ?? 0);
        const totalNodes = Number(row.total_nodes ?? 0);
        const operationalNodes = Number(row.operational_nodes ?? 0);
        const totalHardware = Number(row.totalHardware ?? 0);
        const totalLicenses = Number(row.totalLicenses ?? 0);
        const activeSessions = Number(row.activeSessions ?? 0);
        const lockedAccounts = Number(row.locked_accounts ?? 0);
        const pendingOutbox = Number(row.pendingOutbox ?? 0);

        return {
          metrics: {
            openTicketsCount: openTickets,
            escalatedTicketsCount: escalatedTickets,
            totalTicketsCount: totalTickets,
            onlineWorkstationsCount: onlineWs,
            totalWorkstationsCount: totalWs,
            operationalApsCount: operationalNodes,
            totalApsCount: totalNodes,
            hardwareAssetsCount: totalHardware,
            softwareLicensesCount: totalLicenses,
            activeSessionsCount: activeSessions,
            lockedAccountsCount: lockedAccounts,
            dbStatus: 'healthy',
          },
          recentTickets: Array.isArray(row.recentTicketsJson) ? row.recentTicketsJson : [],
          readiness: {
            status: 'healthy',
            checks: { database: 'up' },
            outboxPending: pendingOutbox,
          },
          health: {
            database: 'Healthy',
            smtpConfigured: this.mailer.isConfigured(),
            outboxPending: pendingOutbox,
            auditLogsCount: Number(row.auditLogsCount ?? 0),
          },
          tickets: {
            total: totalTickets,
            open: openTickets,
            escalated: escalatedTickets,
            resolved: resolvedTickets,
          },
          workstations: {
            total: totalWs,
            online: onlineWs,
            maintenance: Number(row.maintenance_ws ?? 0),
            offline: Number(row.offline_ws ?? 0),
          },
          network: {
            totalNodes,
            operational: operationalNodes,
            degradedOrOffline: Number(row.degraded_nodes ?? 0),
          },
          inventory: {
            hardwareCount: totalHardware,
            softwareLicenseCount: totalLicenses,
            expiringLicenses: Number(row.expiringLicenses ?? 0),
          },
          security: {
            activeSessions,
            lockedOrAtRiskAccounts: lockedAccounts,
            pendingActivations: Number(row.pending_activations ?? 0),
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

    // Best effort: the ticket is saved, so the answer does not wait for the mail server.
    void this.emailNewTicket(created, session.userId).catch(() => undefined);

    return created;
  }

  private async emailNewTicket(
    created: { ticketCode: string; category: string; summary: string },
    requesterUserId: string,
  ): Promise<void> {
    const { ticketCode } = created;
    const [reqUser, itUsers] = await Promise.all([
      this.prisma.userAccount.findUnique({
        where: { id: requesterUserId },
        include: { person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
      }),
      // Active IT Support Officers hear about the newly filed ticket (excluding creator if self-assigned).
      this.prisma.userRole.findMany({
        where: { revokedAt: null, role: { code: ActorCode.ACT_14 }, user: { status: 'Active' }, userId: { not: requesterUserId } },
        select: { user: { select: { email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } } } },
        take: 10,
      }),
    ]);
    const emailRequester = async () => {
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
    };
    await Promise.allSettled([
      emailRequester(),
      ...itUsers.map((r) => {
        const email = (r.user?.email || r.user?.person?.primaryEmail || '').trim();
        if (!email) return Promise.resolve();
        const name = `${r.user?.person?.firstName ?? ''} ${r.user?.person?.lastName ?? ''}`.trim() || r.user?.username || 'IT Support Officer';
        return this.mailer.sendSupportTicketEmail({
          toEmail: email,
          recipientName: name,
          ticketCode,
          status: 'New Ticket Assigned to IT Support',
          summary: `[${created.category}] ${created.summary}`,
        });
      }),
    ]);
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

    // Best effort: the change is saved, so the answer does not wait for the mail server.
    void this.emailTicketUpdate(existing, dto.status).catch(() => undefined);

    return updated;
  }

  private async emailTicketUpdate(
    existing: { requesterUserId: string; ticketCode: string; category: string; summary: string },
    status: string,
  ): Promise<void> {
    const reqUser = await this.prisma.userAccount.findUnique({
      where: { id: existing.requesterUserId },
      include: { person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
    });
    const emailRequester = async () => {
      const toEmail = (reqUser?.email || reqUser?.person?.primaryEmail || '').trim();
      if (toEmail) {
        const name = `${reqUser?.person?.firstName ?? ''} ${reqUser?.person?.lastName ?? ''}`.trim() || reqUser?.username || 'User';
        await this.mailer.sendSupportTicketEmail({
          toEmail,
          recipientName: name,
          ticketCode: existing.ticketCode,
          status,
          summary: existing.summary,
        });
      }
    };
    const emailAdmins = async () => {
      if (status === 'EscalatedToSuperAdmin') {
        const admins = await this.prisma.userRole.findMany({
          where: { revokedAt: null, role: { code: ActorCode.ACT_01 }, user: { status: 'Active' } },
          select: { user: { select: { email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } } } },
          take: 5,
        });
        await Promise.allSettled(
          admins.map((r) => {
            const email = (r.user?.email || r.user?.person?.primaryEmail || '').trim();
            if (!email) return Promise.resolve();
            const name = `${r.user?.person?.firstName ?? ''} ${r.user?.person?.lastName ?? ''}`.trim() || r.user?.username || 'Super Admin';
            return this.mailer.sendSupportTicketEmail({
              toEmail: email,
              recipientName: name,
              ticketCode: existing.ticketCode,
              status: 'Escalated to Super Admin',
              summary: `[${existing.category}] ${existing.summary}`,
            });
          }),
        );
      }
    };
    await Promise.allSettled([emailRequester(), emailAdmins()]);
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

  /** One page of recoverable accounts, searched across all accounts, with the exact total. */
  async listRecoverableAccountsPage(opts: { search?: string; limit?: number | string; status?: string } = {}) {
    if (opts.status && !ACCOUNT_STATUSES.includes(opts.status)) {
      throw Errors.validation(`Unknown account status '${opts.status}'. Allowed: ${ACCOUNT_STATUSES.join(', ')}.`);
    }
    const requested = Number(opts.limit);
    const take = Number.isFinite(requested) && requested > 0 ? Math.min(Math.floor(requested), 1000) : 200;
    const q = String(opts.search ?? '').trim();
    // "Abebe Kebede": every word has to match one of the person's names.
    const words = q.split(/\s+/).filter(Boolean);
    const name = (word: string) => ({ contains: word, mode: 'insensitive' as const });
    const where: Prisma.UserAccountWhereInput = {
      ...(opts.status ? { status: opts.status } : {}),
      ...(q
      ? {
          OR: [
            ...(words.length > 1
              ? [
                  {
                    AND: words.map((word) => ({
                      person: { OR: [{ firstName: name(word) }, { middleName: name(word) }, { lastName: name(word) }] },
                    })),
                  },
                ]
              : []),
            { username: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { person: { firstName: { contains: q, mode: 'insensitive' } } },
            { person: { lastName: { contains: q, mode: 'insensitive' } } },
            { person: { primaryEmail: { contains: q, mode: 'insensitive' } } },
            { userRoles: { some: { revokedAt: null, role: { name: { contains: q, mode: 'insensitive' } } } } },
          ],
        }
      : {}),
    };
    const [items, total] = await Promise.all([
      this.listRecoverableAccounts({ where, take }),
      this.prisma.userAccount.count({ where }),
    ]);
    return { items, total };
  }

  async listRecoverableAccounts(page?: { where?: Prisma.UserAccountWhereInput; take?: number }) {
    // Narrow projection: this lists every account, so loading full person/user rows (incl. password
    // hashes) cost ~2.7 s on the IT Support dashboard at 7k accounts. Response shape is unchanged.
    const users = await this.prisma.userAccount.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        status: true,
        failedLoginCount: true,
        mustChangePassword: true,
        isProtected: true,
        person: { select: { firstName: true, lastName: true, primaryEmail: true } },
        userRoles: { where: { revokedAt: null }, select: { role: { select: { code: true, name: true } } } },
      },
      orderBy: { username: 'asc' },
      ...(page?.where ? { where: page.where } : {}),
      ...(page?.take ? { take: page.take } : {}),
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
   * Blocks IT Support (ACT-14) from recovering SuperAdmin/Director accounts.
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
        'SC-05 / BR-030 Separation of Duties: IT Support cannot issue password resets for Super Admin or Director accounts. Escalate to Super Admin.',
        'PRIVILEGED_ACCOUNT_RECOVERY_BLOCKED',
      );
    }

    const isPending =
      user.status === 'PendingActivation' ||
      user.status === 'Invited' ||
      (!user.activatedAt && Boolean(user.mustChangePassword));
    const purpose: 'Activation' | 'Recovery' = isPending ? 'Activation' : 'Recovery';
    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(isPending ? 72 : 24);
    const fullName = `${user.person.firstName} ${user.person.lastName}`.trim() || user.username;
    const targetEmail = user.email || user.person.primaryEmail || '';

    await this.prisma.$transaction(async (tx) => {
      // Retire only prior tokens of the same purpose so recovery never invalidates a live activation link
      await tx.activationToken.updateMany({
        where: { userId: user.id, purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      });

      await tx.activationToken.create({
        data: {
          userId: user.id,
          purpose,
          tokenHash,
          channel: targetEmail ? 'Email' : 'Manual',
          expiresAt,
        },
      });

      await tx.userAccount.update({
        where: { id: user.id },
        data: {
          ...(purpose === 'Recovery' ? { mustChangePassword: true } : {}),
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
            purpose,
            expiresAt: expiresAt.toISOString(),
            channel: targetEmail ? 'Email' : 'Manual',
          },
        },
        tx,
      );
    });

    if (purpose === 'Recovery') {
      await this.sessionService?.revokeAllUserSessions?.(user.id, 'SupervisedPasswordRecovery');
    }

    const mailResult = targetEmail
      ? await this.mailer.sendActivationInvite({
          toEmail: targetEmail,
          fullName,
          username: user.username,
          roleTitle: user.userRoles[0]?.role.name || 'SMIS User',
          activationToken: rawToken,
          expiresAt,
          purpose,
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
    let readiness: any;
    let activeSessionsCount = 0;
    let outboxPending = 0;
    let outboxDeadLetter = 0;
    let totalAuditLogs = 0;

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
        WITH ob AS (
          SELECT
            COUNT(*) FILTER (WHERE status = 'Pending')::int AS outbox_pending,
            COUNT(*) FILTER (WHERE status = 'DeadLetter')::int AS outbox_dead_letter
          FROM outbox_event
        ),
        lb AS (
          SELECT created_at, status FROM backup_record ORDER BY created_at DESC LIMIT 1
        )
        SELECT
          ob.outbox_pending,
          ob.outbox_dead_letter,
          (SELECT COUNT(*)::int FROM session WHERE revoked_at IS NULL AND expires_at > NOW()) AS active_sessions,
          (SELECT COUNT(*)::int FROM audit_log) AS total_audit_logs,
          (SELECT created_at FROM lb) AS last_backup_at,
          (SELECT status FROM lb) AS last_backup_status
        FROM ob
      `;
      activeSessionsCount = Number(row?.active_sessions ?? 0);
      outboxPending = Number(row?.outbox_pending ?? 0);
      outboxDeadLetter = Number(row?.outbox_dead_letter ?? 0);
      totalAuditLogs = Number(row?.total_audit_logs ?? 0);
      readiness = {
        status: outboxDeadLetter > 25 ? 'degraded' : 'ready',
        timestamp: new Date().toISOString(),
        dependencies: { database: { status: 'connected' } },
        outbox: { pendingEvents: outboxPending, deadLetterEvents: outboxDeadLetter },
        latestBackup: row?.last_backup_at
          ? { createdAt: row.last_backup_at, status: row.last_backup_status }
          : null,
      };
    } else {
      const [r, ac, op, od, al] = await Promise.all([
        this.health.getReadiness(),
        this.prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
        this.prisma.outboxEvent.count({ where: { status: 'Pending' } }),
        this.prisma.outboxEvent.count({ where: { status: 'DeadLetter' } }),
        this.prisma.auditLog.count(),
      ]);
      readiness = r;
      activeSessionsCount = ac;
      outboxPending = op;
      outboxDeadLetter = od;
      totalAuditLogs = al;
    }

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
