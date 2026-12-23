import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';

export interface HealthLivenessResult {
  status: 'UP' | 'DOWN';
  timestamp: string;
  uptimeSeconds: number;
}

export interface HealthReadinessResult {
  status: 'UP' | 'DEGRADED' | 'DOWN';
  timestamp: string;
  checks: {
    database: {
      status: 'UP' | 'DOWN';
      latencyMs: number;
      error?: string;
    };
    outboxQueue: {
      status: 'UP' | 'DEGRADED';
      pendingCount: number;
      deadLetterCount: number;
    };
    disasterRecovery: {
      status: 'UP' | 'DEGRADED' | 'DOWN';
      latestBackupAt?: Date | null;
      lastRestoreVerifiedAt?: Date | null;
      isRehearsalCompliant: boolean;
      daysSinceLastRehearsal?: number | null;
    };
    memory: {
      rssMb: number;
      heapUsedMb: number;
    };
  };
}

/**
 * Enterprise System Health & Disaster Recovery Verification Service (MOD-16, INT-13, SC-32)
 * Source Authority: ARCHITECTURE.md, INT-13, SC-32, Table 4.1
 *
 * Rules:
 * - Real-time probes for container orchestration (liveness / readiness)
 * - SC-32: Disaster recovery rehearsal verification. Backup restore rehearsal must be verified within 30 days.
 * - Outbox queue monitoring to detect background dispatcher stalls or deadletters
 */
@Injectable()
export class SystemHealthService {
  private readonly logger = new Logger(SystemHealthService.name);

  // Maximum allowed interval for disaster recovery restore rehearsal (30 days in ms)
  public static readonly REHEARSAL_WINDOW_DAYS = 30;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Liveness probe (INT-13)
   */
  getLiveness(): HealthLivenessResult {
    return {
      status: 'UP',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  /**
   * Comprehensive readiness probe (INT-13, SC-32)
   */
  async getReadiness(): Promise<HealthReadinessResult> {
    const timestamp = new Date().toISOString();
    let isDbUp = false;
    let dbLatencyMs = 0;
    let dbError: string | undefined;

    // The queue and backup probes run with the connectivity probe; they count only when the database is up.
    const queueProbe = Promise.allSettled([
      this.prisma.outboxEvent.count({ where: { status: 'Pending' } }),
      this.prisma.outboxEvent.count({ where: { status: 'DeadLetter' } }),
    ]);
    const backupProbe = Promise.allSettled([
      this.prisma.backupRecord.findFirst({
        where: { status: { in: ['Completed', 'Verified'] } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // 1. Database Connectivity Probe
    const dbStart = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbLatencyMs = Date.now() - dbStart;
      isDbUp = true;
    } catch (err: any) {
      dbError = err?.message || 'Database connection error';
      this.logger.error(`Readiness probe failed database query: ${dbError}`);
    }

    // 2. Outbox Queue Depth Probe
    let pendingOutbox = 0;
    let deadLetters = 0;
    if (isDbUp) {
      const [pending, dead] = await queueProbe;
      if (pending.status === 'fulfilled') {
        pendingOutbox = pending.value;
        if (dead.status === 'fulfilled') deadLetters = dead.value;
      }
    }

    const outboxStatus: 'UP' | 'DEGRADED' =
      deadLetters > 0 || pendingOutbox > 500 ? 'DEGRADED' : 'UP';

    // 3. Disaster Recovery & Backup Rehearsal Probe (SC-32)
    let latestBackupAt: Date | null = null;
    let lastRestoreVerifiedAt: Date | null = null;
    let isRehearsalCompliant = false;
    let daysSinceLastRehearsal: number | null = null;

    if (isDbUp) {
      const [backup] = await backupProbe;
      const latestBackup = backup.status === 'fulfilled' ? backup.value : null;
      if (latestBackup) {
        latestBackupAt = latestBackup.createdAt;
        lastRestoreVerifiedAt = latestBackup.restoreVerifiedAt;

        if (latestBackup.restoreVerifiedAt) {
          const diffMs = Date.now() - new Date(latestBackup.restoreVerifiedAt).getTime();
          daysSinceLastRehearsal = Math.floor(diffMs / (1000 * 3600 * 24));
          isRehearsalCompliant = daysSinceLastRehearsal <= SystemHealthService.REHEARSAL_WINDOW_DAYS;
        }
      }
    }

    const drStatus: 'UP' | 'DEGRADED' | 'DOWN' = !latestBackupAt
      ? 'DEGRADED'
      : isRehearsalCompliant
      ? 'UP'
      : 'DEGRADED';

    // 4. Memory Probe
    const memory = process.memoryUsage();
    const rssMb = Math.round((memory.rss / (1024 * 1024)) * 10) / 10;
    const heapUsedMb = Math.round((memory.heapUsed / (1024 * 1024)) * 10) / 10;

    // Overall Status
    const overallStatus: 'UP' | 'DEGRADED' | 'DOWN' = !isDbUp
      ? 'DOWN'
      : outboxStatus === 'DEGRADED' || drStatus === 'DEGRADED'
      ? 'DEGRADED'
      : 'UP';

    return {
      status: overallStatus,
      timestamp,
      checks: {
        database: {
          status: isDbUp ? 'UP' : 'DOWN',
          latencyMs: dbLatencyMs,
          error: dbError,
        },
        outboxQueue: {
          status: outboxStatus,
          pendingCount: pendingOutbox,
          deadLetterCount: deadLetters,
        },
        disasterRecovery: {
          status: drStatus,
          latestBackupAt,
          lastRestoreVerifiedAt,
          isRehearsalCompliant,
          daysSinceLastRehearsal,
        },
        memory: {
          rssMb,
          heapUsedMb,
        },
      },
    };
  }
}
