import { Injectable, Logger, type OnApplicationShutdown, Optional } from '@nestjs/common';
import { constants } from 'node:fs';
import { access, mkdir, readdir, rename, rm } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { Prisma, type BackupRecord } from '@prisma/client';
import { Errors, SmisDomainError } from '@mafed/shared';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../../audit/audit-log.service.js';
import { RealtimeService } from '../../events/realtime.service.js';
import {
  BackupArchiveError,
  BackupKeyring,
  BACKUP_FORMAT_VERSION,
  MIN_KEY_LENGTH,
  readArchive,
  readArchiveHeader,
  sha256OfFile,
  verifyLegacyArchive,
  writeArchive,
} from './backup-crypto.js';
import {
  checkSnapshotLines,
  clearRehearsalDatabase,
  isRehearsalDatabase,
  openSnapshotClient,
  restoreSnapshot,
  SnapshotError,
  takeSnapshot,
} from './database-snapshot.js';

export interface BackupCaller {
  userId: string;
  actorCode: string;
  ipAddress?: string;
}

type CheckKind = 'Integrity' | 'Rehearsal';

const HEARTBEAT_MS = 10_000;
/** A running job renews its heartbeat every 10 seconds; after two silent minutes its process is gone. */
const STALE_AFTER_MS = 120_000;
const INTERRUPTED = 'The server stopped before this finished. Please start it again.';

/**
 * Encrypted database snapshots (SC-32). A request only records the job; the work runs in the background of this API
 * process and its real outcome is written to backup_record, which is what the page shows.
 *
 * There is deliberately no way to restore over the live database from here: a rehearsal writes only to the separate
 * database in BACKUP_RECOVERY_DATABASE_URL, and a real recovery is an operator procedure (restore-cli.ts).
 */
@Injectable()
export class BackupService implements OnApplicationShutdown {
  private readonly logger = new Logger(BackupService.name);
  private readonly active = new Map<string, 'snapshot' | 'check'>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private get directory(): string {
    return resolve(process.env.BACKUP_STORAGE_PATH?.trim() || './storage/backups');
  }

  /** The direct address is preferred: a snapshot is one long transaction. */
  private get sourceUrl(): string | undefined {
    return process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim() || undefined;
  }

  private get recoveryUrl(): string | undefined {
    return process.env.BACKUP_RECOVERY_DATABASE_URL?.trim() || undefined;
  }

  private filePath(record: Pick<BackupRecord, 'encryptedArchivePath'>): string {
    return join(this.directory, basename(record.encryptedArchivePath.replace(/\\/g, '/')));
  }

  async list() {
    await this.closeInterruptedJobs();
    const records = await this.prisma.backupRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
    const userIds = [...new Set(records.map((r) => r.triggeredByUserId).filter((id): id is string => Boolean(id)))];
    const users = userIds.length
      ? await this.prisma.userAccount.findMany({
          where: { id: { in: userIds } },
          select: { id: true, username: true, person: { select: { firstName: true, lastName: true } } },
          take: userIds.length,
        })
      : [];
    const names = new Map(
      users.map((u) => [u.id, `${u.person?.firstName ?? ''} ${u.person?.lastName ?? ''}`.trim() || u.username]),
    );
    const keyring = new BackupKeyring();
    return {
      success: true,
      backups: await Promise.all(
        records.map(async (r) => ({
          ...this.present(r),
          startedBy: r.triggeredByUserId ? (names.get(r.triggeredByUserId) ?? null) : null,
          fileFound: r.status === 'Completed' ? await this.exists(this.filePath(r)) : null,
          keyAvailable: r.keyId ? Boolean(keyring.find(r.keyId)) : null,
        })),
      ),
      setup: {
        snapshotProblem: this.snapshotProblem(),
        rehearsalProblem: this.recoveryUrl ? null : 'No separate recovery database is set up on the server yet.',
      },
    };
  }

  private present(r: BackupRecord) {
    const details = (r.detailsJson ?? {}) as { progress?: number; otherSchemas?: string[] };
    return {
      id: r.id,
      backupType: r.backupType,
      status: r.status === 'Verified' ? 'Completed' : r.status,
      createdAt: r.createdAt,
      startedAt: r.startedAt,
      completedAt: r.completedAt,
      failureReason: r.failureReason,
      progress: r.status === 'Running' ? (details.progress ?? 0) : null,
      byteSize: Number(r.byteSize),
      sha256Checksum: r.sha256Checksum.trim() || null,
      keyId: r.keyId,
      tableCount: r.tableCount,
      rowCount: r.rowCount === null ? null : Number(r.rowCount),
      notIncluded: details.otherSchemas ?? [],
      integrityVerifiedAt: r.integrityVerifiedAt,
      restoreVerifiedAt: r.restoreVerifiedAt,
      check: r.checkKind
        ? {
            kind: r.checkKind,
            status: r.checkStatus,
            startedAt: r.checkStartedAt,
            finishedAt: r.checkFinishedAt,
            message: r.checkMessage,
          }
        : null,
    };
  }

  private snapshotProblem(): string | null {
    if (!new BackupKeyring().current) {
      return `The snapshot encryption key (BACKUP_ENCRYPTION_KEY, at least ${MIN_KEY_LENGTH} characters) is not set on the server.`;
    }
    if (!this.sourceUrl) return 'The database address is not set on the server.';
    return null;
  }

  async start(caller: BackupCaller) {
    const problem = this.snapshotProblem();
    if (problem) throw Errors.illegalState(`${problem} No snapshot was made.`, 'BACKUP_NOT_CONFIGURED');
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      await access(this.directory, constants.W_OK);
    } catch {
      throw Errors.illegalState('The server cannot write to the snapshot folder. No snapshot was made.', 'BACKUP_STORAGE_UNAVAILABLE');
    }
    await this.closeInterruptedJobs();

    const now = new Date();
    let record: BackupRecord;
    try {
      record = await this.prisma.backupRecord.create({
        data: {
          backupType: 'OnDemand',
          encryptedArchivePath: '',
          sha256Checksum: '',
          byteSize: 0n,
          status: 'Running',
          startedAt: now,
          heartbeatAt: now,
          triggeredByUserId: caller.userId,
        },
      });
    } catch (err) {
      // backup_record_one_running_uidx: one snapshot at a time, whichever API instance started it.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw Errors.conflict('A snapshot is already being made. Please wait for it to finish.', 'BACKUP_RUNNING');
      }
      throw err;
    }
    await this.logEvent('BACKUP_STARTED', record.id, caller);
    this.active.set(record.id, 'snapshot');
    void this.runSnapshot(record.id, caller);
    return { success: true, backup: this.present(record) };
  }

  private async runSnapshot(id: string, caller: BackupCaller): Promise<void> {
    const fileName = `mafed_snapshot_${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}_${id.slice(0, 8)}.mafedbak`;
    const finalPath = join(this.directory, fileName);
    const partialPath = `${finalPath}.partial`;
    let progress = 0;
    const heartbeat = this.heartbeat(id, () => ({ detailsJson: { progress } }));
    try {
      // Only one snapshot runs at a time, so an unfinished file is left over from a server that stopped.
      for (const name of await readdir(this.directory)) {
        if (name.endsWith('.mafedbak.partial')) await rm(join(this.directory, name), { force: true });
      }

      const keyring = new BackupKeyring();
      const client = openSnapshotClient(this.sourceUrl!);
      let result: Awaited<ReturnType<typeof takeSnapshot<{ sha256: string; byteSize: number }>>>;
      try {
        result = await takeSnapshot(
          client,
          // The last 10% is reading the finished file back.
          { mustContainBackupId: id, onProgress: (done, total) => (progress = Math.floor((done / total) * 90)) },
          (lines) => writeArchive(partialPath, keyring.current!, id, lines),
        );
      } finally {
        await client.$disconnect();
      }
      await this.verifyFile(partialPath, result.written.sha256, keyring);
      await rename(partialPath, finalPath);

      const { manifest, otherSchemas, written } = result;
      const finishedAt = new Date();
      await heartbeat.stop();
      await this.finish(id, {
        status: 'Completed',
        encryptedArchivePath: fileName,
        sha256Checksum: written.sha256,
        byteSize: BigInt(written.byteSize),
        keyId: keyring.current!.id,
        formatVersion: BACKUP_FORMAT_VERSION,
        tableCount: manifest.tableCount,
        rowCount: BigInt(manifest.rowCount),
        completedAt: finishedAt,
        integrityVerifiedAt: finishedAt,
        detailsJson: {
          otherSchemas,
          tables: Object.fromEntries(Object.entries(manifest.tables).map(([name, t]) => [name, t.rows])),
        },
      });
      await this.logEvent('BACKUP_CREATED', id, caller, {
        fileName,
        sha256Checksum: written.sha256,
        byteSize: written.byteSize,
        tables: manifest.tableCount,
        rows: manifest.rowCount,
      });
    } catch (err) {
      const reason = this.explain(err, 'The snapshot could not be made.');
      await heartbeat.stop();
      await rm(partialPath, { force: true }).catch(() => undefined);
      await this.finish(id, { status: 'Failed', failureReason: reason, completedAt: new Date(), detailsJson: Prisma.DbNull });
      await this.logEvent('BACKUP_FAILED', id, caller, { reason });
    } finally {
      this.active.delete(id);
      this.announce();
    }
  }

  /** Integrity check or restore rehearsal of a finished snapshot, in the background. */
  async startCheck(id: string, kind: CheckKind, caller: BackupCaller) {
    if (kind === 'Rehearsal' && !this.recoveryUrl) {
      throw Errors.illegalState(
        'No separate recovery database is set up on the server (BACKUP_RECOVERY_DATABASE_URL). Nothing was tested.',
        'BACKUP_RECOVERY_NOT_CONFIGURED',
      );
    }
    await this.closeInterruptedJobs();
    const record = await this.prisma.backupRecord.findUnique({ where: { id } });
    if (!record) throw Errors.notFound('Snapshot not found.');
    if (record.status !== 'Completed' && record.status !== 'Verified') {
      throw Errors.illegalState('Only a finished snapshot can be checked.', 'BACKUP_NOT_COMPLETED');
    }
    // Rehearsals share one recovery database, so only one check runs at a time.
    const busy = await this.prisma.backupRecord.count({ where: { checkStatus: 'Running' } });
    if (busy > 0) throw Errors.conflict('Another snapshot check is still running. Please wait for it to finish.', 'BACKUP_CHECK_RUNNING');
    const now = new Date();
    const updated = await this.prisma.backupRecord.update({
      where: { id },
      data: { checkKind: kind, checkStatus: 'Running', checkStartedAt: now, checkFinishedAt: null, checkMessage: null, heartbeatAt: now },
    });
    await this.logEvent(kind === 'Rehearsal' ? 'BACKUP_REHEARSAL_STARTED' : 'BACKUP_CHECK_STARTED', id, caller);
    this.active.set(id, 'check');
    void this.runCheck(record, kind, caller);
    return { success: true, backup: this.present(updated) };
  }

  private async runCheck(record: BackupRecord, kind: CheckKind, caller: BackupCaller): Promise<void> {
    const heartbeat = this.heartbeat(record.id, () => ({}));
    const event = kind === 'Rehearsal' ? 'BACKUP_REHEARSAL' : 'BACKUP_CHECK';
    try {
      const path = this.filePath(record);
      if (!(await this.exists(path))) throw new BackupArchiveError('The snapshot file is no longer in the snapshot folder.');
      const keyring = new BackupKeyring();
      const manifest = await this.verifyFile(path, record.sha256Checksum.trim(), keyring);
      const verifiedAt = new Date();
      let message: string;
      if (kind === 'Integrity') {
        message = manifest
          ? `The file is unchanged and opens with its key. All ${manifest.rowCount.toLocaleString('en-US')} records in ${manifest.tableCount} tables are readable.`
          : 'The file is unchanged and opens with its key.';
      } else {
        if (!manifest) throw new BackupArchiveError('This snapshot was made by an older version and cannot be tested here.');
        const notes = await this.rehearse(path, keyring);
        message = [
          `Restored into the recovery database and compared: all ${manifest.rowCount.toLocaleString('en-US')} records in ${manifest.tableCount} tables match. The test copy was then removed.`,
          ...notes,
        ].join(' ');
      }
      const finishedAt = new Date();
      await heartbeat.stop();
      await this.finish(record.id, {
        checkStatus: 'Passed',
        checkFinishedAt: finishedAt,
        checkMessage: message,
        integrityVerifiedAt: verifiedAt,
        ...(kind === 'Rehearsal' ? { restoreVerifiedAt: finishedAt } : {}),
      });
      await this.logEvent(`${event}_PASSED`, record.id, caller, { result: message });
    } catch (err) {
      const reason = this.explain(err, 'The check could not be completed.');
      await heartbeat.stop();
      await this.finish(record.id, { checkStatus: 'Failed', checkFinishedAt: new Date(), checkMessage: reason });
      await this.logEvent(`${event}_FAILED`, record.id, caller, { reason });
    } finally {
      this.active.delete(record.id);
      this.announce();
    }
  }

  private async rehearse(path: string, keyring: BackupKeyring): Promise<string[]> {
    // The live database is never marked for rehearsals and never empty, so the restore refuses it by itself. A marked
    // live database would mean a rehearsal copy was put into service: refuse before it can be cleared.
    const live = openSnapshotClient(this.sourceUrl!);
    try {
      if (await isRehearsalDatabase(live)) {
        throw new SnapshotError('The live database is marked as a rehearsal database. Nothing was tested or changed.');
      }
    } finally {
      await live.$disconnect();
    }
    const target = openSnapshotClient(this.recoveryUrl!);
    try {
      const { notes } = await restoreSnapshot(target, readArchive(path, keyring), { rehearsal: true });
      await clearRehearsalDatabase(target);
      return notes;
    } finally {
      await target.$disconnect();
    }
  }

  /** Checksum, authentication tag and every row digest. Returns null for files written before format 2. */
  private async verifyFile(path: string, expectedSha256: string, keyring: BackupKeyring) {
    if ((await sha256OfFile(path)) !== expectedSha256) {
      throw new BackupArchiveError('The snapshot file is damaged or has been changed since it was made.');
    }
    if ((await readArchiveHeader(path)) === null) {
      if (await verifyLegacyArchive(path, keyring)) return null;
      throw new BackupArchiveError('The snapshot file could not be opened with the keys set on the server.');
    }
    return checkSnapshotLines(readArchive(path, keyring));
  }

  private heartbeat(id: string, extra: () => Prisma.BackupRecordUpdateInput) {
    let writing: Promise<unknown> = Promise.resolve();
    const timer = setInterval(() => {
      writing = this.prisma.backupRecord
        .update({ where: { id }, data: { heartbeatAt: new Date(), ...extra() } })
        .catch(() => undefined);
    }, HEARTBEAT_MS);
    timer.unref();
    return {
      stop: async () => {
        clearInterval(timer);
        await writing;
      },
    };
  }

  private async finish(id: string, data: Prisma.BackupRecordUpdateInput): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.prisma.backupRecord.update({ where: { id }, data });
        return;
      } catch (err) {
        // Left as Running, the job is reported as interrupted once its heartbeat is stale.
        if (attempt === 3) {
          this.logger.error(`Outcome of snapshot job ${id} could not be saved: ${this.redact(err)}`);
          return;
        }
        await new Promise((r) => setTimeout(r, attempt * 1000));
      }
    }
  }

  private async closeInterruptedJobs(): Promise<void> {
    const stale = new Date(Date.now() - STALE_AFTER_MS);
    const notMine = { id: { notIn: [...this.active.keys()] }, heartbeatAt: { lt: stale } };
    await Promise.all([
      this.prisma.backupRecord.updateMany({
        where: { ...notMine, status: 'Running' },
        data: { status: 'Failed', failureReason: INTERRUPTED, completedAt: new Date() },
      }),
      this.prisma.backupRecord.updateMany({
        where: { ...notMine, checkStatus: 'Running' },
        data: { checkStatus: 'Failed', checkMessage: INTERRUPTED, checkFinishedAt: new Date() },
      }),
    ]);
  }

  async onApplicationShutdown(): Promise<void> {
    const ids = [...this.active.keys()];
    if (ids.length === 0) return;
    await Promise.allSettled([
      this.prisma.backupRecord.updateMany({
        where: { id: { in: ids }, status: 'Running' },
        data: { status: 'Failed', failureReason: INTERRUPTED, completedAt: new Date() },
      }),
      this.prisma.backupRecord.updateMany({
        where: { id: { in: ids }, checkStatus: 'Running' },
        data: { checkStatus: 'Failed', checkMessage: INTERRUPTED, checkFinishedAt: new Date() },
      }),
    ]);
  }

  private async exists(path: string): Promise<boolean> {
    return access(path).then(
      () => true,
      () => false,
    );
  }

  private explain(err: unknown, fallback: string): string {
    this.logger.error(`${fallback} ${this.redact(err)}`);
    if (err instanceof SnapshotError || err instanceof BackupArchiveError || err instanceof SmisDomainError) return err.message;
    const code = (err as { code?: string } | null)?.code ?? (err as { errorCode?: string } | null)?.errorCode;
    if (code === 'ENOSPC') return `${fallback} The server's disk is full.`;
    if (code === 'EACCES' || code === 'EPERM') return `${fallback} The server cannot write to the snapshot folder.`;
    if (code && /^P10\d\d$/.test(code)) return `${fallback} The database could not be reached with the address set on the server.`;
    return `${fallback} The technical reason is in the server log.`;
  }

  /** Database errors can quote connection addresses and record values; neither belongs in a log. */
  private redact(err: unknown): string {
    const e = err as { message?: string; code?: string } | null;
    return `${e?.code ? `[${e.code}] ` : ''}${(e?.message ?? String(err)).replace(/postgres(ql)?:\/\/\S+/gi, '[database address]').slice(-400)}`;
  }

  private async logEvent(action: string, id: string, caller: BackupCaller, details?: Record<string, unknown>): Promise<void> {
    await this.audit
      .log({
        entityType: 'BackupRecord',
        entityId: id,
        eventCategory: 'Ops',
        action,
        actorUserId: caller.userId,
        actorCode: caller.actorCode,
        ipAddress: caller.ipAddress,
        details,
      })
      .catch((err) => this.logger.error(`Audit row ${action} was not written: ${this.redact(err)}`));
  }

  private announce(): void {
    this.realtime?.publish({ domain: 'admin', action: 'backup.updated', broad: true });
  }
}
