import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NotificationDispatcherService } from '../../src/communications/notification-dispatcher.service.js';

describe('NotificationDispatcherService (MOD-13, EV-11, TC-053)', () => {
  let service: NotificationDispatcherService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      userAccount: {
        findUnique: vi.fn(),
      },
      student: {
        findUnique: vi.fn(),
      },
      guardian: {
        findUnique: vi.fn(),
      },
      parentStudentLink: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
      },
      notification: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        updateManyAndReturn: vi.fn(),
      },
      notificationDelivery: {
        createMany: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    service = new NotificationDispatcherService(mockPrisma, mockAudit);
  });

  it('enforces TC-053: rejects notification when recipient is not a verified linked guardian', async () => {
    mockPrisma.userAccount.findUnique.mockResolvedValue({
      id: 'unrelated-user-1',
      personId: 'person-unrelated',
    });

    mockPrisma.student.findUnique.mockResolvedValue({
      id: 'stud-100',
      personId: 'person-student',
    });

    mockPrisma.guardian.findUnique.mockResolvedValue({
      id: 'guard-unrelated',
      personId: 'person-unrelated',
    });

    // No link or unverified link
    mockPrisma.parentStudentLink.findUnique.mockResolvedValue(null);

    await expect(
      service.dispatchNotification({
        recipientUserId: 'unrelated-user-1',
        studentContextId: 'stud-100',
        category: 'Attendance',
        title: 'Unexcused Absence Alert',
        body: 'Your child was recorded absent.',
      }),
    ).rejects.toThrow(/TC-053 Isolation Violation/);
  });

  it('enforces TC-053: rejects when parent link lacks notification access', async () => {
    mockPrisma.userAccount.findUnique.mockResolvedValue({
      id: 'parent-user-1',
      personId: 'person-parent',
    });

    mockPrisma.student.findUnique.mockResolvedValue({
      id: 'stud-100',
      personId: 'person-student',
    });

    mockPrisma.guardian.findUnique.mockResolvedValue({
      id: 'guard-1',
      personId: 'person-parent',
    });

    // Link exists but notificationAccess is false
    mockPrisma.parentStudentLink.findUnique.mockResolvedValue({
      guardianId: 'guard-1',
      studentId: 'stud-100',
      verificationStatus: 'Verified',
      notificationAccess: false,
    });

    await expect(
      service.dispatchNotification({
        recipientUserId: 'parent-user-1',
        studentContextId: 'stud-100',
        category: 'Finance',
        title: 'Tuition Reminder',
        body: 'Monthly tuition is due.',
      }),
    ).rejects.toThrow(/TC-053 Isolation Violation/);
  });

  it('successfully dispatches multichannel notification to verified linked guardian (TC-053, EV-11)', async () => {
    mockPrisma.userAccount.findUnique.mockResolvedValue({
      id: 'parent-user-1',
      personId: 'person-parent',
    });

    mockPrisma.student.findUnique.mockResolvedValue({
      id: 'stud-100',
      personId: 'person-student',
    });

    mockPrisma.guardian.findUnique.mockResolvedValue({
      id: 'guard-1',
      personId: 'person-parent',
    });

    mockPrisma.parentStudentLink.findUnique.mockResolvedValue({
      guardianId: 'guard-1',
      studentId: 'stud-100',
      verificationStatus: 'Verified',
      notificationAccess: true,
    });

    mockPrisma.notification.create.mockImplementation(async ({ data }: any) => ({
      id: 'notif-1',
      ...data,
      createdAt: new Date(),
    }));

    const result = await service.dispatchNotification({
      recipientUserId: 'parent-user-1',
      studentContextId: 'stud-100',
      category: 'Attendance',
      title: 'Tardiness Notice',
      body: 'Student was marked late for Period 1.',
      channels: ['InApp', 'SMS'],
    });

    expect(result.notificationId).toBe('notif-1');
    expect(result.deliveries).toHaveLength(2);
    expect(result.deliveries[0].channel).toBe('InApp');
    expect(result.deliveries[1].channel).toBe('SMS');
    // Every returned delivery is the row that was saved, in one statement.
    expect(mockPrisma.notificationDelivery.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.notificationDelivery.createMany.mock.calls[0][0].data).toEqual([
      { id: result.deliveries[0].deliveryId, notificationId: 'notif-1', channel: 'InApp', status: 'Delivered', providerMessageId: null },
      { id: result.deliveries[1].deliveryId, notificationId: 'notif-1', channel: 'SMS', status: 'Pending', providerMessageId: null },
    ]);
    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('marks notification as read by authorized recipient', async () => {
    mockPrisma.notification.updateManyAndReturn.mockResolvedValue([{ id: 'notif-1', readAt: new Date() }]);

    const updated = await service.markAsRead('notif-1', 'user-1');
    expect(updated.readAt).toBeInstanceOf(Date);
    expect(mockPrisma.notification.updateManyAndReturn).toHaveBeenCalledWith({
      where: { id: 'notif-1', recipientUserId: 'user-1' },
      data: { readAt: expect.any(Date) },
    });
  });

  it('refuses to mark a missing notification or one that belongs to somebody else', async () => {
    mockPrisma.notification.updateManyAndReturn.mockResolvedValue([]);
    mockPrisma.notification.findUnique.mockResolvedValueOnce({ id: 'notif-1', recipientUserId: 'user-2' });
    await expect(service.markAsRead('notif-1', 'user-1')).rejects.toThrow(/another user/);
    mockPrisma.notification.findUnique.mockResolvedValueOnce(null);
    await expect(service.markAsRead('notif-1', 'user-1')).rejects.toThrow(/not found/);
  });
});
