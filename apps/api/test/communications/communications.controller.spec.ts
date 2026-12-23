import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CommunicationsController } from '../../src/communications/communications.controller.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('CommunicationsController (MOD-13, UC-35..UC-38)', () => {
  let mockMessagingPolicy: any;
  let controller: CommunicationsController;
  let mockAnnouncementService: any;
  let mockRequestService: any;
  let mockNotificationDispatcher: any;

  const mockSession: SmisSession = {
    sessionId: 'sess-comms-1',
    userId: '00000000-0000-0000-0000-000000000001',
    primaryActor: 'ACT-03',
    activeActors: ['ACT-03'],
    roles: ['SchoolDirector'],
    permissions: ['comms:manage'],
    impersonatorUserId: null,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 3600000),
  };

  beforeEach(() => {
    mockAnnouncementService = {
      createDraft: vi.fn().mockResolvedValue({ id: 'ann-1', status: 'Draft' }),
      publishAnnouncement: vi.fn().mockResolvedValue({ id: 'ann-1', status: 'Published' }),
      withdrawAnnouncement: vi.fn().mockResolvedValue({ id: 'ann-1', status: 'Withdrawn' }),
      getAnnouncementsForFeed: vi.fn().mockResolvedValue([{ id: 'ann-1' }]),
      getAnnouncementById: vi.fn().mockResolvedValue({ id: 'ann-1' }),
    };

    mockRequestService = {
      submitRequest: vi.fn().mockResolvedValue({ id: 'req-1', ticketNumber: 'REQ-2026-000001' }),
      assignRequest: vi.fn().mockResolvedValue({ id: 'req-1', status: 'Assigned' }),
      addComment: vi.fn().mockResolvedValue({ id: 'c-1', bodySanitized: 'Hello' }),
      resolveRequest: vi.fn().mockResolvedValue({ id: 'req-1', status: 'Resolved' }),
      closeRequest: vi.fn().mockResolvedValue({ id: 'req-1', status: 'Closed' }),
      listUserRequests: vi.fn().mockResolvedValue([{ id: 'req-1' }]),
      listStaffQueue: vi.fn().mockResolvedValue([{ id: 'req-1' }]),
      getRequestById: vi.fn().mockResolvedValue({ id: 'req-1' }),
    };

    mockNotificationDispatcher = {
      dispatchNotification: vi.fn().mockResolvedValue({
        notificationId: 'notif-1',
        deliveries: [{ channel: 'InApp', status: 'Delivered' }],
      }),
      getUserNotifications: vi.fn().mockResolvedValue([{ id: 'notif-1' }]),
      markAsRead: vi.fn().mockResolvedValue({ id: 'notif-1', readAt: new Date() }),
      markAllAsRead: vi.fn().mockResolvedValue({ count: 3 }),
    };

    mockMessagingPolicy = {
      profile: vi.fn().mockResolvedValue({ userId: 'u', personId: 'p', roles: ['ACT-04'], kind: 'staff' }),
      assertCanContact: vi.fn().mockResolvedValue({ contact: {}, studentContextId: null }),
    };
    controller = new CommunicationsController(
      mockAnnouncementService,
      mockRequestService,
      mockNotificationDispatcher,
      mockMessagingPolicy,
    );
  });

  it('delegates announcement drafting and publishing (UC-35, WF-15)', async () => {
    const draftRes = await controller.createAnnouncementDraft(
      {
        title: 'Sports Day 2026',
        body: 'Annual sports day activities',
        audienceScope: 'Public',
      },
      mockSession,
    );
    expect(draftRes.status).toBe('Draft');
    expect(mockAnnouncementService.createDraft).toHaveBeenCalled();

    const pubRes = await controller.publishAnnouncement(
      '00000000-0000-0000-0000-000000000001',
      mockSession,
    );
    expect(pubRes.status).toBe('Published');
  });

  it('delegates institutional requests submission and assignment (UC-36, TC-054)', async () => {
    const reqRes = await controller.submitRequest(
      {
        category: 'FeeClarification',
        initialMessage: 'Inquiry regarding registration fee waiver',
      },
      mockSession,
    );
    expect(reqRes.ticketNumber).toBe('REQ-2026-000001');

    const assignRes = await controller.assignRequest(
      '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000002',
      mockSession,
    );
    expect(assignRes.status).toBe('Assigned');
  });

  it('refuses a free-text notice to someone the sender may not contact', async () => {
    mockMessagingPolicy.assertCanContact.mockRejectedValueOnce(new Error('You are not allowed to contact this person.'));
    await expect(
      controller.dispatchNotification(
        { recipientUserId: '00000000-0000-0000-0000-000000000009', category: 'Academic', title: 'x', body: 'y' },
        mockSession,
      ),
    ).rejects.toThrow('not allowed');
    expect(mockNotificationDispatcher.dispatchNotification).not.toHaveBeenCalled();
  });

  it('delegates notification dispatching and read status management (UC-37, TC-053)', async () => {
    const notifRes = await controller.dispatchNotification(
      {
        recipientUserId: '00000000-0000-0000-0000-000000000002',
        category: 'Academic',
        title: 'Report Card Published',
        body: 'Term 1 grades are now viewable in portal.',
      },
      mockSession,
    );
    expect(notifRes.notificationId).toBe('notif-1');
    expect(mockMessagingPolicy.assertCanContact).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'staff' }),
      '00000000-0000-0000-0000-000000000002',
      null,
    );

    const markRes = await controller.markNotificationAsRead(
      '00000000-0000-0000-0000-000000000001',
      mockSession,
    );
    expect(markRes.id).toBe('notif-1');
  });

  it('gives a visitor who is not signed in public announcements only, whatever the query says', async () => {
    await controller.getAnnouncementsFeed('false', 'grade-1', undefined);
    expect(mockAnnouncementService.getAnnouncementsForFeed).toHaveBeenLastCalledWith(
      expect.objectContaining({ isPublicOnly: true }),
    );
    await controller.getAnnouncementsFeed(undefined, undefined, mockSession);
    expect(mockAnnouncementService.getAnnouncementsForFeed).toHaveBeenLastCalledWith(
      expect.objectContaining({ isPublicOnly: false }),
    );
  });
});
