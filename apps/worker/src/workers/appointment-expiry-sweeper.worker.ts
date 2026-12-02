/**
 * MAFED Academy SMIS — Leadership Appointment Expiry & Rotation Sweeper Worker
 * Enforces IC-11 (Strict Leadership Appointment Term Boundary) and WF-08 (Staff Lifecycle).
 * Automatically ends expired Department Head / Head of Grade appointments so dynamic RBAC reverts to Teacher.
 */

import { QueueService, Job } from '../queue/queue.service.js';
import { ActorCode, OutboxEventType } from '@mafed/shared';
import type { WorkerDbClient } from '../db/prisma.js';

export interface LeadershipAppointmentRecord {
  id: string;
  staffId: string;
  userId: string;
  staffName: string;
  leadershipRole: 'DEPARTMENT_HEAD' | 'HEAD_OF_GRADE';
  departmentOrGrade: string;
  startDate: Date;
  endDate: Date;
  status: 'ACTIVE' | 'EXPIRED' | 'ROTATED';
  currentAssignedRole: ActorCode | string;
}

export interface AppointmentSweeperResult {
  scannedCount: number;
  expiredCount: number;
  rolesRevertedToTeacher: number;
  expiredAppointmentIds: string[];
}

export class AppointmentExpirySweeperWorker {
  private readonly queueService: QueueService;
  private readonly prisma?: WorkerDbClient | null;
  private readonly appointments = new Map<string, LeadershipAppointmentRecord>();

  constructor(queueService: QueueService, prisma?: WorkerDbClient | null) {
    this.queueService = queueService;
    this.prisma = prisma;
    this.registerWorker();
  }

  private registerWorker(): void {
    this.queueService.registerWorker('appointment-expiry-queue', async (_job: Job) => {
      return this.sweepExpiredAppointments();
    });
  }

  public registerAppointment(appt: LeadershipAppointmentRecord): void {
    this.appointments.set(appt.id, appt);
  }

  public getAppointment(id: string): LeadershipAppointmentRecord | undefined {
    return this.appointments.get(id);
  }

  /**
   * Main sweep routine: finds Active appointments where endDate <= asOfDate,
   * transitions them to Ended (IC-11), emits EV-10 outbox events, and notifies HR/Director.
   */
  public async sweepExpiredAppointments(asOfDate: Date = new Date()): Promise<AppointmentSweeperResult> {
    if (this.prisma) {
      return this.sweepExpiredAppointmentsDb(asOfDate);
    }

    const result: AppointmentSweeperResult = {
      scannedCount: 0,
      expiredCount: 0,
      rolesRevertedToTeacher: 0,
      expiredAppointmentIds: [],
    };

    const activeAppts = Array.from(this.appointments.values()).filter((a) => a.status === 'ACTIVE');
    result.scannedCount = activeAppts.length;

    for (const appt of activeAppts) {
      if (appt.endDate.getTime() <= asOfDate.getTime()) {
        appt.status = 'EXPIRED';
        appt.currentAssignedRole = ActorCode.ACT_08;
        result.expiredCount += 1;
        result.rolesRevertedToTeacher += 1;
        result.expiredAppointmentIds.push(appt.id);

        await this.queueService.add('notification-queue', 'send-email-sms', {
          type: 'LEADERSHIP_ROTATION_EXPIRED',
          recipientUserId: appt.userId,
          message: `MAFED Academy HR: Appointment for ${appt.staffName} as ${appt.leadershipRole} has concluded (IC-11). Role reverted to Teacher (ACT-08).`,
        });
      }
    }

    return result;
  }

  private async sweepExpiredAppointmentsDb(asOfDate: Date): Promise<AppointmentSweeperResult> {
    const prisma = this.prisma!;
    const result: AppointmentSweeperResult = {
      scannedCount: 0,
      expiredCount: 0,
      rolesRevertedToTeacher: 0,
      expiredAppointmentIds: [],
    };

    const activeRows = await prisma.appointment.findMany({
      where: { status: 'Active' },
      include: {
        employee: {
          include: {
            person: {
              include: { userAccount: { select: { id: true, email: true } } },
            },
          },
        },
      },
    });

    result.scannedCount = activeRows.length;
    const expiredRows = activeRows.filter((a: any) => new Date(a.endDate).getTime() <= asOfDate.getTime());
    if (expiredRows.length === 0) {
      return result;
    }

    const hrAndDirectorUsers = await prisma.userAccount.findMany({
      where: {
        status: 'Active',
        userRoles: {
          some: {
            revokedAt: null,
            role: { code: { in: [ActorCode.ACT_03, ActorCode.ACT_06] } },
          },
        },
      },
      select: { id: true, email: true },
    });

    for (const appt of expiredRows) {
      const staffPerson = appt.employee?.person;
      const staffName = staffPerson
        ? `${staffPerson.firstName || ''} ${staffPerson.lastName || ''}`.trim()
        : appt.employeeId;
      const staffUserId = staffPerson?.userAccount?.id;
      const staffEmail = staffPerson?.userAccount?.email || staffPerson?.primaryEmail;

      await prisma.$transaction(async (tx) => {
        await tx.appointment.update({
          where: { id: appt.id },
          data: { status: 'Ended' },
        });

        await tx.outboxEvent.create({
          data: {
            eventType: OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED,
            aggregateType: 'Appointment',
            aggregateId: appt.id,
            payload: {
              appointmentId: appt.id,
              employeeId: appt.employeeId,
              appointmentType: appt.appointmentType,
              endedAt: asOfDate.toISOString(),
            },
            status: 'Pending',
          },
        });

        await tx.auditLog.create({
          data: {
            eventCategory: 'Governance',
            action: 'APPOINTMENT_EXPIRED_BY_WORKER',
            targetEntity: 'Appointment',
            targetId: appt.id,
            reason: `IC-11 automatic term conclusion (${appt.appointmentType})`,
            afterRedacted: { status: 'Ended', endDate: appt.endDate },
          },
        });
      });

      result.expiredCount += 1;
      result.rolesRevertedToTeacher += 1;
      result.expiredAppointmentIds.push(appt.id);

      if (staffUserId || staffEmail) {
        await this.queueService.add('notification-queue', 'send-email-sms', {
          type: 'LEADERSHIP_ROTATION_EXPIRED',
          recipientUserId: staffUserId,
          recipientEmail: staffEmail,
          category: 'Announcement',
          title: 'Leadership Appointment Term Concluded',
          message: `MAFED Academy: Your temporary leadership appointment (${appt.appointmentType}) has reached its end date (IC-11). Your active authority has reverted to Teacher (ACT-08).`,
        });
      }

      for (const leader of hrAndDirectorUsers) {
        await this.queueService.add('notification-queue', 'send-email-sms', {
          type: 'LEADERSHIP_ROTATION_EXPIRED',
          recipientUserId: leader.id,
          recipientEmail: leader.email || undefined,
          category: 'Announcement',
          title: 'Appointment Term Expired (IC-11)',
          message: `MAFED Academy HR: ${appt.appointmentType} appointment for ${staffName} has concluded (IC-11).`,
        });
      }
    }

    return result;
  }
}
