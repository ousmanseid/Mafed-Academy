/**
 * MAFED Academy SMIS — Acceptance Verification Test Harness
 * Provides unified test contexts, mock repositories, security assertions,
 * and actor factories for TC-001 through TC-097.
 */

import { ActorCode, ModuleCode, OutboxEventType } from '@mafed/shared';

export interface TestUser {
  id: string;
  username: string;
  passwordHash: string;
  actorCode: ActorCode | string;
  status: 'ACTIVE' | 'LOCKED' | 'SUSPENDED';
  failedLoginAttempts: number;
  assignedRole: string;
}

export interface TestApplication {
  id: string;
  applicationNumber: string;
  applicantName: string;
  gradeLevel: number;
  academicYear: string;
  status: string;
  feePaid: boolean;
  documentsComplete: boolean;
  entranceExamScore?: number;
  assignedStudentId?: string;
}

export class AcceptanceTestHarness {
  public users = new Map<string, TestUser>();
  public applications = new Map<string, TestApplication>();
  public students = new Map<string, any>();
  public enrollments = new Map<string, any>();
  public parentLinks = new Map<string, any>();
  public auditLogs: any[] = [];
  public outboxEvents: any[] = [];

  constructor() {
    this.seedDefaultUsers();
  }

  private seedDefaultUsers(): void {
    const roles: Array<{ actor: ActorCode; name: string }> = [
      { actor: ActorCode.ACT_01, name: 'superadmin' },
      { actor: ActorCode.ACT_02, name: 'admin' },
      { actor: ActorCode.ACT_03, name: 'director' },
      { actor: ActorCode.ACT_04, name: 'registrar' },
      { actor: ActorCode.ACT_05, name: 'admissions' },
      { actor: ActorCode.ACT_06, name: 'hr_officer' },
      { actor: ActorCode.ACT_07, name: 'accountant' },
      { actor: ActorCode.ACT_08, name: 'teacher_1' },
      { actor: ActorCode.ACT_09, name: 'dept_head' },
      { actor: ActorCode.ACT_10, name: 'grade_head' },
      { actor: ActorCode.ACT_11, name: 'student_1' },
      { actor: ActorCode.ACT_12, name: 'parent_1' },
      { actor: ActorCode.ACT_14, name: 'it_support' },
      { actor: ActorCode.ACT_15, name: 'board_member' },
      { actor: ActorCode.ACT_16, name: 'auditor' },
    ];

    for (const r of roles) {
      this.users.set(r.name, {
        id: `usr-${r.actor.toLowerCase()}`,
        username: r.name,
        // Argon2id mock hash
        passwordHash: `$argon2id$v=19$m=65536,t=3,p=4$fakeSalt$${r.name}Hash`,
        actorCode: r.actor,
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        assignedRole: r.actor,
      });
    }
  }

  public recordAudit(actor: string, action: string, entity: string, entityId: string, details?: any): void {
    this.auditLogs.push({
      id: `aud-${Date.now()}-${this.auditLogs.length}`,
      actor,
      action,
      entity,
      entityId,
      timestamp: new Date(),
      details,
    });
  }

  public emitOutbox(eventType: OutboxEventType | string, aggregateType: string, aggregateId: string, payload: any): void {
    this.outboxEvents.push({
      id: `evt-${Date.now()}-${this.outboxEvents.length}`,
      eventType,
      aggregateType,
      aggregateId,
      payload,
      createdAt: new Date(),
      status: 'PENDING',
    });
  }
}
