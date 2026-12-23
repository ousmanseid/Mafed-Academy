import { describe, expect, it, vi } from 'vitest';
import { ReceiptService } from '../../src/finance/receipt.service.js';

describe('ReceiptService — external recipient selection', () => {
  it('emails student, verified active guardian (with guardian name), and distinct payerUserId, deduplicated case-insensitively', async () => {
    const prisma = {
      student: {
        findUnique: vi.fn().mockResolvedValue({
          person: { firstName: 'Biniam', lastName: 'Alemu', primaryEmail: 'student@example.org' },
          parentStudentLinks: [
            {
              guardian: {
                person: { firstName: 'Tigist', lastName: 'Alemu', primaryEmail: 'PARENT@example.org' },
              },
            },
          ],
        }),
      },
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          email: 'payer.uncle@example.org',
          person: { firstName: 'Samuel', lastName: 'Tadesse', primaryEmail: 'payer.uncle@example.org' },
        }),
      },
    } as any;
    const mailer = {
      sendOfficialReceiptEmail: vi.fn().mockResolvedValue({ sent: true, status: 'SENT' }),
    } as any;

    const service = new ReceiptService(prisma, {} as any, {} as any, mailer);
    await (service as any).emailReceipt({
      receiptNumber: 'RCT-2026-000042',
      paymentId: 'pay-1',
      issuedToName: 'Biniam Alemu',
      amountEtb: 4500,
      studentId: 'stu-1',
      payerUserId: 'usr-payer-1',
      coveredPeriods: [{ periodLabel: 'Term 1' }],
    });

    expect(mailer.sendOfficialReceiptEmail).toHaveBeenCalledTimes(3);
    const calls = mailer.sendOfficialReceiptEmail.mock.calls.map((c: any[]) => ({
      to: c[0].toEmail,
      name: c[0].recipientName,
    }));
    expect(calls).toEqual([
      { to: 'student@example.org', name: 'Biniam Alemu' },
      { to: 'PARENT@example.org', name: 'Tigist Alemu' },
      { to: 'payer.uncle@example.org', name: 'Samuel Tadesse' },
    ]);
  });

  it('deduplicates when payer email matches guardian email with different casing', async () => {
    const prisma = {
      student: {
        findUnique: vi.fn().mockResolvedValue({
          person: { firstName: 'Biniam', lastName: 'Alemu', primaryEmail: null },
          parentStudentLinks: [
            {
              guardian: {
                person: { firstName: 'Tigist', lastName: 'Alemu', primaryEmail: 'parent@example.org' },
              },
            },
          ],
        }),
      },
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          email: 'PARENT@example.org',
          person: { firstName: 'Tigist', lastName: 'Alemu', primaryEmail: 'PARENT@example.org' },
        }),
      },
    } as any;
    const mailer = {
      sendOfficialReceiptEmail: vi.fn().mockResolvedValue({ sent: true, status: 'SENT' }),
    } as any;

    const service = new ReceiptService(prisma, {} as any, {} as any, mailer);
    await (service as any).emailReceipt({
      receiptNumber: 'RCT-2026-000043',
      paymentId: 'pay-2',
      issuedToName: 'Biniam Alemu',
      amountEtb: 4500,
      studentId: 'stu-1',
      payerUserId: 'usr-parent-1',
      coveredPeriods: [{ periodLabel: 'Term 1' }],
    });

    expect(mailer.sendOfficialReceiptEmail).toHaveBeenCalledTimes(1);
    expect(mailer.sendOfficialReceiptEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'parent@example.org',
        recipientName: 'Tigist Alemu',
      }),
    );
  });
});
