import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import {
  ActorCode,
  Errors,
  OutboxEventType,
  type AppointmentStatusChangedPayload,
} from '@mafed/shared';

export interface CreateAppointmentDto {
  employeeId: string;
  appointmentType: 'DepartmentHead' | 'HeadOfGrade' | string;
  departmentId?: string;
  gradeId?: string;
  sectionId?: string;
  startDate: string | Date;
  endDate: string | Date;
}

/**
 * Enterprise Temporal Leadership Appointment Service
 * Source Authority: IC-11, WF-13, BR-030, TC-068..TC-070
 *
 * Rules:
 * - IC-11: Temporal appointment validity: endDate >= startDate
 * - BR-030: Elevated permissions are active strictly while startDate <= now <= endDate
 * - Only one active DepartmentHead per department, and one HeadOfGrade per grade
 * - State transitions: Draft -> Active -> Ended | Revoked
 * - Emits EV-10: appointment.status_changed
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class LeadershipAppointmentService {
  private readonly logger = new Logger(LeadershipAppointmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * Create leadership appointment (IC-11, WF-13)
   */
  async createAppointment(dto: CreateAppointmentDto, actorUserId: string) {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    // Rule IC-11: Date order constraint
    if (startDate >= endDate) {
      throw Errors.validation('Appointment start date must precede end date (IC-11).');
    }

    const checksDepartment = dto.appointmentType === 'DepartmentHead' && Boolean(dto.departmentId);
    const checksGrade = dto.appointmentType === 'HeadOfGrade' && Boolean(dto.gradeId);
    const [employee, activeDeptHead, activeGradeHead] = await Promise.all([
      this.prisma.employee.findUnique({
        where: { id: dto.employeeId },
        include: { person: true },
      }),
      checksDepartment
        ? this.prisma.appointment.findFirst({
            where: {
              appointmentType: 'DepartmentHead',
              departmentId: dto.departmentId,
              status: 'Active',
              endDate: { gte: new Date() },
            },
          })
        : null,
      checksGrade
        ? this.prisma.appointment.findFirst({
            where: {
              appointmentType: 'HeadOfGrade',
              gradeId: dto.gradeId,
              status: 'Active',
              endDate: { gte: new Date() },
            },
          })
        : null,
    ]);

    if (!employee) {
      throw Errors.notFound(`Employee ${dto.employeeId} not found.`);
    }

    // Verify scope conflicts: only one active appointment of same type per scope
    if (checksDepartment) {
      if (activeDeptHead && activeDeptHead.employeeId !== dto.employeeId) {
        throw Errors.conflict(
          'An active Department Head already exists for this department (WF-13).',
          'DUPLICATE_ACTIVE_APPOINTMENT',
        );
      }
    }

    if (checksGrade) {
      if (activeGradeHead && activeGradeHead.employeeId !== dto.employeeId) {
        throw Errors.conflict(
          'An active Head of Grade already exists for this grade (WF-13).',
          'DUPLICATE_ACTIVE_APPOINTMENT',
        );
      }
    }

    const appointment = await this.prisma.appointment.create({
      data: {
        employeeId: dto.employeeId,
        appointmentType: dto.appointmentType,
        departmentId: dto.departmentId || null,
        gradeId: dto.gradeId || null,
        sectionId: dto.sectionId || null,
        startDate,
        endDate,
        status: 'Draft',
        approvedByUserId: null,
      },
    });

    await this.audit.log({
      entityType: 'Appointment',
      entityId: appointment.id,
      action: 'CREATE',
      actorUserId,
      afterState: {
        employeeId: dto.employeeId,
        appointmentType: dto.appointmentType,
        status: 'Draft',
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
    });

    this.logger.log(
      `Created ${dto.appointmentType} appointment ${appointment.id} for ${employee.employeeCode}`,
    );

    return appointment;
  }

  /**
   * Activate temporal appointment (WF-13, EV-10)
   */
  async activateAppointment(appointmentId: string, actorUserId: string) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
    });

    if (!appointment) {
      throw Errors.notFound(`Appointment ${appointmentId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id: appointmentId },
        data: { status: 'Active', approvedByUserId: actorUserId },
      });

      const scopeId = updated.departmentId || updated.gradeId || updated.sectionId || 'INSTITUTION';

      // Emit EV-10: appointment.status_changed (DBR-04)
      const payload: AppointmentStatusChangedPayload = {
        aggregateId: appointmentId,
        occurredAt: new Date().toISOString(),
        actorUserId,
        appointmentId,
        employeeId: updated.employeeId,
        appointmentType: updated.appointmentType as any,
        scopeId,
        previousStatus: appointment.status,
        newStatus: 'Active',
      };

      await this.outbox.emit(
        OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED,
        payload,
        tx,
      );

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'Appointment',
          entityId: appointmentId,
          action: 'APPROVE',
          actorUserId,
          actorCode: ActorCode.ACT_03,
          beforeState: { status: appointment.status },
          afterState: { status: 'Active' },
        },
        tx,
      );

      this.logger.log(`Activated appointment ${appointmentId}`);
      return updated;
    });
  }

  /**
   * End or revoke appointment (WF-13, EV-10)
   */
  async endAppointment(appointmentId: string, actorUserId: string, reason: string) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
    });

    if (!appointment) {
      throw Errors.notFound(`Appointment ${appointmentId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id: appointmentId },
        data: { status: 'Ended' },
      });

      const scopeId = updated.departmentId || updated.gradeId || updated.sectionId || 'INSTITUTION';

      // Emit EV-10 (DBR-04)
      const payload: AppointmentStatusChangedPayload = {
        aggregateId: appointmentId,
        occurredAt: new Date().toISOString(),
        actorUserId,
        appointmentId,
        employeeId: updated.employeeId,
        appointmentType: updated.appointmentType as any,
        scopeId,
        previousStatus: appointment.status,
        newStatus: 'Ended',
      };

      await this.outbox.emit(
        OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED,
        payload,
        tx,
      );

      await this.audit.log(
        {
          entityType: 'Appointment',
          entityId: appointmentId,
          action: 'REVOKE',
          actorUserId,
          actorCode: ActorCode.ACT_03,
          beforeState: { status: appointment.status },
          afterState: { status: 'Ended', reason },
        },
        tx,
      );

      this.logger.log(`Ended appointment ${appointmentId}: ${reason}`);
      return updated;
    });
  }

  /**
   * Runtime evaluation of active temporal appointment (Layer 4 AuthZ, IC-11, BR-030, TC-070)
   */
  async hasActiveAppointment(
    employeeId: string,
    appointmentType: string,
    scopeId?: string,
  ): Promise<{ active: boolean; appointment?: any }> {
    const now = new Date();

    const appointment = await this.prisma.appointment.findFirst({
      where: {
        employeeId,
        appointmentType,
        status: 'Active',
        startDate: { lte: now },
        endDate: { gte: now },
        OR: scopeId
          ? [
              { departmentId: scopeId },
              { gradeId: scopeId },
              { sectionId: scopeId },
            ]
          : undefined,
      },
    });

    return {
      active: !!appointment,
      appointment: appointment || undefined,
    };
  }
}
