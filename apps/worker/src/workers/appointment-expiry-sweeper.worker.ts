/**
 * MAFED Academy SMIS — Leadership Appointment Expiry & Rotation Sweeper Worker
 * Enforces IC-11 (Strict Leadership Appointment Term Boundary) and WF-08 (Staff Lifecycle).
 * Automatically revokes expired Department Head / Grade Head authorities back to Teacher.
 */

import { QueueService, Job } from '../queue/queue.service.js';
import { ActorCode } from '@mafed/shared';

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
  private readonly appointments = new Map<string, LeadershipAppointmentRecord>();

  constructor(queueService: QueueService) {
    this.queueService = queueService;
    this.registerWorker();
  }

  private registerWorker(): void {
    this.queueService.registerWorker('appointment-expiry-queue', async (job: Job) => {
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
   * Main sweep routine: finds all ACTIVE appointments where endDate <= now,
   * updates status to EXPIRED, and reverts user authority to standard Teacher (ACT-08) (IC-11).
   */
  public async sweepExpiredAppointments(asOfDate: Date = new Date()): Promise<AppointmentSweeperResult> {
    const result: AppointmentSweeperResult = {
      scannedCount: 0,
      expiredCount: 0,
      rolesRevertedToTeacher: 0,
      expiredAppointmentIds: [],
    };

    const activeAppts = Array.from(this.appointments.values()).filter(
      (a) => a.status === 'ACTIVE'
    );

    result.scannedCount = activeAppts.length;

    for (const appt of activeAppts) {
      if (appt.endDate.getTime() <= asOfDate.getTime()) {
        // Term has elapsed! Enforce IC-11
        appt.status = 'EXPIRED';
        appt.currentAssignedRole = ActorCode.ACT_08; // Revert to Teacher
        result.expiredCount += 1;
        result.rolesRevertedToTeacher += 1;
        result.expiredAppointmentIds.push(appt.id);

        // Notify HR and Director of appointment conclusion and role rotation
        await this.queueService.add('notification-queue', 'send-email-sms', {
          type: 'LEADERSHIP_ROTATION_EXPIRED',
          recipientEmail: 'hr@mafed.edu.et',
          message: `MAFED Academy HR: Appointment for ${appt.staffName} as ${appt.leadershipRole} has concluded (IC-11). Role reverted to Teacher (ACT-08).`,
        });
      }
    }

    return result;
  }
}
