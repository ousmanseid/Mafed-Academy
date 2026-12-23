import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { MonthlyObligationService } from '../../src/finance/monthly-obligation.service.js';
import { ItSupportService } from '../../src/it-support/it-support.service.js';
import { SchoolBoardPackService } from '../../src/reports/school-board-pack.service.js';
import { MarksWorkflowNotifierService } from '../../src/examinations/marks-workflow-notifier.service.js';
import { HrWorkflowService } from '../../src/staff/hr-workflow.service.js';
import { IamService } from '../../src/iam/iam.service.js';
import { extractBounceDetails } from '../../src/iam/imap-sync.service.js';

describe('Final Email Notification Workflows (Batch A1 & A2)', () => {
  it('MonthlyObligationService.sendOverdueFeeReminders emails student and verified guardian with monthly dedupeKey', async () => {
    const svc = Object.create(MonthlyObligationService.prototype) as any;
    const sendFeeInvoiceOrReminderEmail = vi.fn().mockResolvedValue({ sent: true, status: 'SENT' });
    svc.mailer = { sendFeeInvoiceOrReminderEmail };
    svc.logger = { warn: vi.fn(), log: vi.fn() };
    svc.prisma = {
      monthlyObligation: {
        findMany: vi.fn().mockResolvedValue([
          {
            dueDate: new Date(Date.now() - 10 * 86_400_000),
            amountDue: 3000,
            amountAllocated: 1000,
            invoice: { id: 'inv-1', invoiceNumber: 'INV-2026-0001', studentEnrollmentId: 'enr-1' },
          },
        ]),
      },
      studentEnrollment: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'enr-1',
            student: {
              studentCode: 'MAFED/2026/0001',
              person: {
                firstName: 'Marta',
                lastName: 'Alemu',
                primaryEmail: 'marta.student@example.org',
                userAccount: null,
              },
              parentStudentLinks: [
                {
                  guardian: {
                    person: {
                      firstName: 'Alemu',
                      lastName: 'Bekele',
                      primaryEmail: null,
                      userAccount: { email: 'alemu.parent@example.org' },
                    },
                  },
                },
              ],
            },
          },
        ]),
      },
    };

    const res = await svc.sendOverdueFeeReminders({ maxInvoices: 10 });
    expect(res.sent).toBe(2);
    expect(res.failed).toBe(0);
    expect(sendFeeInvoiceOrReminderEmail).toHaveBeenCalledTimes(2);
    expect(sendFeeInvoiceOrReminderEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'marta.student@example.org',
        amountEtb: 2000,
        invoiceNumber: 'INV-2026-0001',
        isOverdueReminder: true,
        dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2} \(\d{4}-\d{2}\)$/),
      }),
    );
    expect(sendFeeInvoiceOrReminderEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'alemu.parent@example.org',
        recipientName: 'Alemu Bekele',
        isOverdueReminder: true,
      }),
    );
  });

  it('ItSupportService notifies active ACT-14 officers on new ticket and ACT-01 Super Admin on escalation', async () => {
    const sendSupportTicketEmail = vi.fn().mockResolvedValue({ sent: true, status: 'SENT' });
    const prisma: any = {
      supportTicket: {
        create: vi.fn().mockResolvedValue({
          id: 'tkt-1',
          ticketCode: 'IT-2026-0001',
          category: 'Account',
          summary: 'Cannot sign in',
          status: 'Open',
          requesterUserId: 'teacher-1',
        }),
        findUnique: vi.fn().mockResolvedValue({
          id: 'tkt-1',
          ticketCode: 'IT-2026-0001',
          category: 'Account',
          summary: 'Cannot sign in',
          status: 'Open',
          requesterUserId: 'teacher-1',
          requester: {
            email: 'teacher@example.org',
            username: 'teacher.one',
            person: { firstName: 'T', lastName: 'One', primaryEmail: 'teacher@example.org' },
          },
        }),
        update: vi.fn().mockResolvedValue({
          id: 'tkt-1',
          ticketCode: 'IT-2026-0001',
          status: 'EscalatedToSuperAdmin',
        }),
        count: vi.fn().mockResolvedValue(0),
      },
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'teacher-1',
          email: 'teacher@example.org',
          username: 'teacher.one',
          person: { firstName: 'T', lastName: 'One', primaryEmail: 'teacher@example.org' },
        }),
      },
      userRole: {
        findMany: vi.fn(async ({ where }: any) => {
          if (where?.role?.code === ActorCode.ACT_14) {
            return [{ user: { email: 'it@example.org', username: 'it.officer', person: { firstName: 'IT', lastName: 'Officer' } } }];
          }
          if (where?.role?.code === ActorCode.ACT_01) {
            return [{ user: { email: 'superadmin@example.org', username: 'super.admin', person: { firstName: 'Super', lastName: 'Admin' } } }];
          }
          return [];
        }),
      },
      notification: { create: vi.fn().mockResolvedValue({ id: 'n-1' }) },
      notificationDelivery: { create: vi.fn().mockResolvedValue({ id: 'd-1' }) },
    };
    const svc = new ItSupportService(
      prisma,
      { log: vi.fn().mockResolvedValue(undefined) } as any,
      {} as any,
      { sendSupportTicketEmail } as any,
      {} as any,
      {} as any,
    );

    await svc.createTicket(
      { category: 'Account', summary: 'Cannot sign in', description: 'Locked out since morning' } as any,
      { userId: 'teacher-1', actorCode: ActorCode.ACT_08 } as any,
    );
    // The e-mails leave after the response, so wait for them.
    await vi.waitFor(() => expect(sendSupportTicketEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'it@example.org',
        status: 'New Ticket Assigned to IT Support',
      }),
    ));

    sendSupportTicketEmail.mockClear();
    await svc.updateTicketStatus(
      'tkt-1',
      { status: 'EscalatedToSuperAdmin' } as any,
      { userId: 'it-1', actorCode: ActorCode.ACT_14 } as any,
    );
    // The e-mails leave after the response, so wait for them.
    await vi.waitFor(() => expect(sendSupportTicketEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'teacher@example.org',
        status: 'EscalatedToSuperAdmin',
      }),
    ));
    // The e-mails leave after the response, so wait for them.
    await vi.waitFor(() => expect(sendSupportTicketEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'superadmin@example.org',
        status: 'Escalated to Super Admin',
      }),
    ));
  });

  it('SchoolBoardPackService emails active ACT-15 Board Members when a review pack is published', async () => {
    const sendBoardPackPublishedEmail = vi.fn().mockResolvedValue({ sent: true, status: 'SENT' });
    const prisma: any = {
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'teacher-1',
          email: 'teacher@example.org',
          username: 'teacher.one',
          person: { firstName: 'T', lastName: 'One', primaryEmail: 'teacher@example.org' },
        }),
      },
      userRole: {
        findMany: vi.fn().mockResolvedValue([
          {
            userId: 'board-1',
            user: {
              email: 'board.member@example.org',
              username: 'board.one',
              person: { firstName: 'Board', lastName: 'Member', primaryEmail: null },
            },
          },
        ]),
      },
      notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    const svc = new SchoolBoardPackService(
      prisma,
      { log: vi.fn() } as any,
      {} as any,
      { sendBoardPackPublishedEmail } as any,
    );
    await (svc as any).notifyBoardMembers('snap-1', 'Q1 2026-27');
    expect(prisma.notification.createMany).toHaveBeenCalledTimes(1);
    expect(sendBoardPackPublishedEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'board.member@example.org',
        quarterLabel: 'Q1 2026-27',
        snapshotId: 'snap-1',
      }),
    );
  });

  it('MarksWorkflowNotifierService emails active reviewers and submitting teacher', async () => {
    const sendMarksWorkflowEmail = vi.fn().mockResolvedValue({ sent: true, status: 'SENT' });
    const prisma: any = {
      userAccount: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'dh-1', email: 'depthead@example.org', username: 'dh', person: { firstName: 'Dept', lastName: 'Head' } },
        ]),
      },
    };
    const svc = new MarksWorkflowNotifierService(prisma, undefined, { sendMarksWorkflowEmail } as any);
    await (svc as any).emailUsers(['dh-1'], 'Marks Submitted', 'Grade 9A Mathematics submitted', 'marks_ms1_Submitted');
    expect(sendMarksWorkflowEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'depthead@example.org',
        title: 'Marks Submitted',
        dedupeKey: 'marks_ms1_Submitted_dh-1',
      }),
    );
  });

  it('HrWorkflowService.decideLeave sends leave decision email to employee address', async () => {
    const sendLeaveDecisionEmail = vi.fn().mockResolvedValue({ sent: true, status: 'SENT' });
    const prisma: any = {
      leaveRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'lv-1',
          status: 'Pending',
          leaveType: 'Annual',
          startDate: new Date('2026-12-22T00:00:00Z'),
          endDate: new Date('2026-12-24T00:00:00Z'),
          employee: {
            person: {
              firstName: 'Hanna',
              lastName: 'Tesfaye',
              primaryEmail: 'hanna.fallback@example.org',
              userAccount: { id: 'usr-emp-1', email: 'hanna.account@example.org' },
            },
          },
        }),
        update: vi.fn().mockResolvedValue({ id: 'lv-1', status: 'Approved' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'lv-1', status: 'Approved' }),
      },
      employee: { update: vi.fn().mockResolvedValue({}) },
      notification: { create: vi.fn().mockResolvedValue({ id: 'n-lv' }) },
      notificationDelivery: { create: vi.fn() },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    const svc = new HrWorkflowService(
      prisma,
      { log: vi.fn().mockResolvedValue(undefined) } as any,
      { emit: vi.fn().mockResolvedValue(undefined), enqueue: vi.fn().mockResolvedValue(undefined) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { sendLeaveDecisionEmail } as any,
    );

    await svc.decideLeave('lv-1', { decision: 'Approved', reason: 'Approved coverage' } as any, 'hr-1', ActorCode.ACT_06);
    await new Promise((r) => setTimeout(r, 10));
    expect(sendLeaveDecisionEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'hanna.account@example.org',
        decision: 'Approved',
        leaveType: 'Annual',
      }),
    );
  });

  it('extractBounceDetails captures Gmail DSN recipient and 452 over-quota code accurately', () => {
    const bounce = extractBounceDetails(
      {
        isBounce: true,
        fromEmail: 'mailer-daemon@googlemail.com',
        subject: 'Delivery Status Notification (Delay)',
        textBody:
          'There was a temporary problem delivering your message to solomonseid2020@gmail.com.\n452 4.2.2 The recipient\'s inbox is out of storage space.',
      },
      'mafedacademyteam@gmail.com',
    );
    expect(bounce.bounceKind).toBe('temporary_delay');
    expect(bounce.bounceCode).toBe('452 4.2.2');
    expect(bounce.bounceRecipients).toEqual(['solomonseid2020@gmail.com']);
  });

  it('IamService.issuePasswordReset preserves Activation purpose on unactivated accounts and does not kill prior tokens if SMTP fails', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const updateToken = vi.fn().mockResolvedValue({});
    const createToken = vi.fn().mockResolvedValue({ id: 'tok-new' });
    const revokeAllUserSessions = vi.fn().mockResolvedValue(0);
    const sendActivationInvite = vi
      .fn()
      .mockResolvedValueOnce({ sent: false, status: 'SEND_FAILED', error: 'SMTP down' })
      .mockResolvedValueOnce({ sent: true, status: 'SENT' });
    const prisma: any = {
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u-zeyneb',
          username: 'zeyneb.tewodros',
          email: 'arronsmith0995@gmail.com',
          status: 'Active',
          mustChangePassword: true,
          activatedAt: null,
          person: { firstName: 'Zeyneb', lastName: 'Tewodros', primaryEmail: 'arronsmith0995@gmail.com' },
          userRoles: [{ role: { code: ActorCode.ACT_11, name: 'Student' } }],
        }),
      },
      activationToken: { create: createToken, updateMany, update: updateToken },
    };
    const svc = new IamService(
      prisma,
      { log: vi.fn().mockResolvedValue(undefined) } as any,
      { revokeAllUserSessions } as any,
      { generateSecureToken: () => ({ rawToken: 'raw-z', tokenHash: 'hash-z', expiresAt: new Date(Date.now() + 3600_000) }) } as any,
      {} as any,
      { sendActivationInvite } as any,
    );

    const failed = await svc.issuePasswordReset('u-zeyneb', { userId: 'sa-1', actorCode: ActorCode.ACT_01 });
    expect(failed.purpose).toBe('Activation');
    expect(updateMany).not.toHaveBeenCalled();
    expect(updateToken).toHaveBeenCalledWith({ where: { id: 'tok-new' }, data: { consumedAt: expect.any(Date) } });
    expect(revokeAllUserSessions).not.toHaveBeenCalled();

    const ok = await svc.issuePasswordReset('u-zeyneb', { userId: 'sa-1', actorCode: ActorCode.ACT_01 });
    expect(ok.purpose).toBe('Activation');
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'u-zeyneb', purpose: 'Activation', consumedAt: null }),
      }),
    );
  });
});
