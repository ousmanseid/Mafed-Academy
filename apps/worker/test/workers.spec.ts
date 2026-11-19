import { describe, it, expect, beforeEach } from 'vitest';
import { QueueService } from '../src/queue/queue.service.js';
import { OutboxPollerWorker } from '../src/workers/outbox-poller.worker.js';
import { NotificationDispatcherWorker } from '../src/workers/notification-dispatcher.worker.js';
import { OfferExpirySweeperWorker } from '../src/workers/offer-expiry-sweeper.worker.js';
import { AppointmentExpirySweeperWorker } from '../src/workers/appointment-expiry-sweeper.worker.js';
import { BackupGeneratorWorker } from '../src/workers/backup-generator.worker.js';
import { RestoreRehearsalWorker } from '../src/workers/restore-rehearsal.worker.js';
import { OutboxEventType, ActorCode } from '@mafed/shared';

describe('MAFED SMIS BullMQ Background Workers Suite', () => {
  let queueService: QueueService;

  beforeEach(async () => {
    queueService = new QueueService('redis://localhost:6379');
    await queueService.start();
  });

  describe('QueueService Infrastructure & Dead-Letter Handling', () => {
    it('manages job enqueueing, lifecycle, and DLQ', async () => {
      let attempts = 0;
      queueService.registerWorker('fail-queue', async () => {
        attempts += 1;
        throw new Error('Simulated transient worker failure');
      });

      const job = await queueService.add('fail-queue', 'failing-job', {}, { attempts: 2, backoffMs: 10 });
      expect(job.status).toBe('waiting');
      expect(job.maxAttempts).toBe(2);

      // Wait a moment for attempts to run
      await new Promise((r) => setTimeout(r, 200));

      const stats = queueService.getStats('fail-queue');
      expect(stats.failed).toBeGreaterThanOrEqual(1);
      expect(queueService.getDeadLetterJobs().length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('OutboxPollerWorker (MOD-02, INT-13)', () => {
    it('processes outbox events EV-01..EV-14 and dispatches downstream jobs', async () => {
      const worker = new OutboxPollerWorker(queueService);

      worker.addEventToOutbox({
        id: 'evt-101',
        eventType: OutboxEventType.EV_01_APPLICATION_SUBMITTED,
        aggregateType: 'AdmissionApplication',
        aggregateId: 'app-101',
        payloadJson: {
          applicationNumber: 'APP-2026-0042',
          applicantPhone: '+251911223344',
          applicantEmail: 'applicant@example.com',
        },
      });

      const pollResult = await worker.pollAndProcess();
      expect(pollResult.processedCount).toBe(1);
      expect(pollResult.successCount).toBe(1);

      const evt = worker.getEvent('evt-101');
      expect(evt?.status).toBe('PUBLISHED');
      expect(evt?.processedAt).toBeDefined();
    });
  });

  describe('NotificationDispatcherWorker (INT-01, INT-02)', () => {
    it('normalizes Ethiopian mobile phone numbers to E.164 (+251...)', () => {
      const dispatcher = new NotificationDispatcherWorker(queueService);

      expect(dispatcher.normalizeEthiopianPhone('0911223344')).toBe('+251911223344');
      expect(dispatcher.normalizeEthiopianPhone('0711223344')).toBe('+251711223344');
      expect(dispatcher.normalizeEthiopianPhone('+251 91 122 3344')).toBe('+251911223344');
      expect(dispatcher.normalizeEthiopianPhone('251911223344')).toBe('+251911223344');

      expect(() => dispatcher.normalizeEthiopianPhone('0811223344')).toThrow();
      expect(() => dispatcher.normalizeEthiopianPhone('12345')).toThrow();
    });

    it('dispatches SMS and Email with delivery logging', async () => {
      const dispatcher = new NotificationDispatcherWorker(queueService);

      const result = await dispatcher.dispatch({
        recipientPhone: '+251911000111',
        recipientEmail: 'parent@example.com',
        recipientUserId: 'usr-parent-1',
        type: 'PAYMENT_RECEIPT',
        message: 'MAFED Academy: Tuition receipt RCT-2026-001 issued.',
      });

      expect(result.smsSent).toBe(true);
      expect(result.emailSent).toBe(true);
      expect(result.inAppCreated).toBe(true);
      expect(result.status).toBe('DELIVERED');
      expect(dispatcher.getDispatchedLogs().length).toBe(1);
    });
  });

  describe('OfferExpirySweeperWorker (IC-10, WF-01)', () => {
    it('sweeps expired admission offers and releases reserved seats back to grade capacity', async () => {
      const sweeper = new OfferExpirySweeperWorker(queueService);

      // Register Grade 9 capacity
      sweeper.registerCapacity({
        gradeId: 'grade-9',
        totalCapacity: 50,
        enrolledSeats: 45,
        reservedSeats: 5,
      });

      // Register expired offer (expired yesterday)
      sweeper.registerOffer({
        id: 'off-expired',
        applicationId: 'app-901',
        gradeId: 'grade-9',
        applicantName: 'Abebe Bikila',
        parentPhone: '+251911223344',
        offeredAt: new Date(Date.now() - 10 * 86400000),
        expiresAt: new Date(Date.now() - 3 * 86400000), // 3 days ago
        status: 'PENDING',
      });

      // Register active offer (expires in 4 days)
      sweeper.registerOffer({
        id: 'off-active',
        applicationId: 'app-902',
        gradeId: 'grade-9',
        applicantName: 'Derartu Tulu',
        parentPhone: '+251911556677',
        offeredAt: new Date(),
        expiresAt: new Date(Date.now() + 4 * 86400000),
        status: 'PENDING',
      });

      const sweepResult = await sweeper.sweepExpiredOffers();
      expect(sweepResult.scannedCount).toBe(2);
      expect(sweepResult.expiredCount).toBe(1);
      expect(sweepResult.seatsReleased).toBe(1);
      expect(sweepResult.expiredOfferIds).toContain('off-expired');

      const expiredOffer = sweeper.getOffer('off-expired');
      expect(expiredOffer?.status).toBe('EXPIRED');

      const capacity = sweeper.getCapacity('grade-9');
      expect(capacity?.reservedSeats).toBe(4); // Decremented from 5 to 4
    });
  });

  describe('AppointmentExpirySweeperWorker (IC-11, WF-08)', () => {
    it('sweeps expired leadership appointments and reverts role to ACT-08 Teacher', async () => {
      const sweeper = new AppointmentExpirySweeperWorker(queueService);

      sweeper.registerAppointment({
        id: 'appt-dept-head',
        staffId: 'stf-001',
        userId: 'usr-001',
        staffName: 'Dr. Belayneh',
        leadershipRole: 'DEPARTMENT_HEAD',
        departmentOrGrade: 'Mathematics',
        startDate: new Date(Date.now() - 365 * 86400000),
        endDate: new Date(Date.now() - 2 * 86400000), // Concluded 2 days ago
        status: 'ACTIVE',
        currentAssignedRole: ActorCode.ACT_09,
      });

      const sweepResult = await sweeper.sweepExpiredAppointments();
      expect(sweepResult.scannedCount).toBe(1);
      expect(sweepResult.expiredCount).toBe(1);
      expect(sweepResult.rolesRevertedToTeacher).toBe(1);

      const appt = sweeper.getAppointment('appt-dept-head');
      expect(appt?.status).toBe('EXPIRED');
      expect(appt?.currentAssignedRole).toBe(ActorCode.ACT_08);
    });
  });

  describe('BackupGeneratorWorker & RestoreRehearsalWorker (SC-32, UC-46)', () => {
    it('generates AES-256-GCM encrypted backup with SHA-256 and successfully rehearses restore', async () => {
      const backupGen = new BackupGeneratorWorker(queueService);
      const restoreRunner = new RestoreRehearsalWorker(queueService);

      const rawSqlDump = Buffer.from(
        '-- MAFED ACADEMY POSTGRESQL 16 DUMP\nCREATE TABLE students (id TEXT PRIMARY KEY, full_name TEXT);\nINSERT INTO students VALUES ("std-1", "Liya Kebede");'
      );

      const { record, encryptedBuffer } = await backupGen.generateEncryptedBackup(rawSqlDump);

      expect(record.status).toBe('COMPLETED');
      expect(record.cipherAlgorithm).toBe('aes-256-gcm');
      expect(record.byteSize).toBe(encryptedBuffer.length);
      expect(record.encryptedSha256).toBeDefined();

      // Run Restore Rehearsal
      const report = await restoreRunner.runRestoreRehearsal(record, encryptedBuffer);

      expect(report.integrityVerified).toBe(true);
      expect(report.decryptionVerified).toBe(true);
      expect(report.unencryptedChecksumMatch).toBe(true);
      expect(report.tableIntegrityCheck.userAccountsVerified).toBe(true);
      expect(report.overallVerdict).toBe('SUCCESS');
      expect(report.certifiedByActor).toBe('ACT-14');
    });

    it('detects tampering and aborts restore rehearsal when buffer is corrupted', async () => {
      const backupGen = new BackupGeneratorWorker(queueService);
      const restoreRunner = new RestoreRehearsalWorker(queueService);

      const rawDump = Buffer.from('MAFED DUMP SAMPLE');
      const { record, encryptedBuffer } = await backupGen.generateEncryptedBackup(rawDump);

      // Corrupt buffer
      const corruptedBuffer = Buffer.from(encryptedBuffer);
      corruptedBuffer[0] = corruptedBuffer[0] ^ 0xff;

      const report = await restoreRunner.runRestoreRehearsal(record, corruptedBuffer);

      expect(report.integrityVerified).toBe(false);
      expect(report.overallVerdict).toBe('INTEGRITY_TAMPER_DETECTED');
    });
  });
});
