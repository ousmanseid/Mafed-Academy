import { randomUUID } from 'node:crypto';
import { Injectable, Optional, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { Errors } from '@mafed/shared';
import { allowsNotification } from '../notification-preferences/notification-preference.policy.js';

export type NotificationCategory =
  | 'Academic'
  | 'Attendance'
  | 'Finance'
  | 'Announcement'
  | 'Security';

export type DeliveryChannel = 'InApp' | 'Email' | 'SMS' | 'Push';

export interface DispatchNotificationDto {
  recipientUserId: string;
  studentContextId?: string;
  category: NotificationCategory;
  title: string;
  body: string;
  channels?: DeliveryChannel[];
}

export interface DispatchedNotificationResult {
  /** Null when the recipient's notification preferences withheld the notification. */
  notificationId: string | null;
  recipientUserId: string;
  category: string;
  title: string;
  /** True when the recipient switched this category off in-app (Part 4 notification preferences). */
  suppressedByPreference?: boolean;
  deliveries: Array<{
    deliveryId: string;
    channel: string;
    status: string;
  }>;
}

/**
 * Enterprise Multichannel Notification Dispatcher Service (MOD-13, EV-11, TC-053)
 * Source Authority: ARCHITECTURE.md, TC-053, IC-04, EV-11
 *
 * Rules:
 * - Isolation Rule TC-053: Notifications are strictly child/parent isolated.
 *   Recipients of student-contextual notifications MUST be verified guardians with notificationAccess = true.
 * - Multi-channel logging: Every notification records delivery rows for InApp and Email. SMS has its own table (sms_message)
 * - Unread tracking & authoritative read receipt timestamps
 */
@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);

  public static readonly ALLOWED_CATEGORIES: NotificationCategory[] = [
    'Academic',
    'Attendance',
    'Finance',
    'Announcement',
    'Security',
  ];

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  /**
   * Validate TC-053 parent/child isolation for student-contextual notifications
   */
  async assertNotificationIsolation(recipientUserId: string, studentContextId: string) {
    const [user, student] = await Promise.all([
      this.prisma.userAccount.findUnique({
        where: { id: recipientUserId },
        include: { person: true },
      }),
      this.prisma.student.findUnique({
        where: { id: studentContextId },
      }),
    ]);

    if (!user) {
      throw Errors.notFound(`Recipient user account ${recipientUserId} not found.`);
    }

    // Check if recipient is the student themselves
    if (!student) {
      throw Errors.notFound(`Student context ${studentContextId} not found.`);
    }

    if (student.personId === user.personId) {
      return true; // Student receiving direct alert
    }

    // Check if recipient is a verified guardian with notification access (IC-04, TC-053)
    const guardian = await this.prisma.guardian.findUnique({
      where: { personId: user.personId },
    });

    if (!guardian) {
      throw Errors.forbidden(
        `TC-053 Isolation Violation: User ${recipientUserId} is not a registered guardian.`,
        'ISOLATION_VIOLATION',
      );
    }

    const link = await this.prisma.parentStudentLink.findUnique({
      where: {
        ic_03_unique_guardian_student: {
          guardianId: guardian.id,
          studentId: studentContextId,
        },
      },
    });

    if (!link || link.verificationStatus !== 'Verified' || !link.notificationAccess) {
      throw Errors.forbidden(
        `TC-053 Isolation Violation: Recipient is not a verified linked guardian with notification access for student ${studentContextId}.`,
        'ISOLATION_VIOLATION',
      );
    }

    return true;
  }

  /**
   * Dispatch a notification with TC-053 isolation enforcement and multi-channel delivery
   */
  async dispatchNotification(
    dto: DispatchNotificationDto,
    senderUserId?: string,
  ): Promise<DispatchedNotificationResult> {
    if (!dto.title || dto.title.trim().length === 0) {
      throw Errors.validation('Notification title is required.');
    }

    if (!dto.body || dto.body.trim().length === 0) {
      throw Errors.validation('Notification body is required.');
    }

    if (!NotificationDispatcherService.ALLOWED_CATEGORIES.includes(dto.category)) {
      throw Errors.validation(`Invalid notification category '${dto.category}'.`);
    }

    // 1. Enforce TC-053 Parent/Child Isolation
    if (dto.studentContextId) {
      await this.assertNotificationIsolation(dto.recipientUserId, dto.studentContextId);
    }

    const requestedChannels: DeliveryChannel[] =
      dto.channels && dto.channels.length > 0 ? dto.channels : ['InApp'];

    // 2. Part 4: respect the recipient's notification preferences. The notification row is the in-app
    // notification, so a recipient who switched the category off in-app gets no row at all; a recipient
    // who switched email off gets no Email delivery. Security notifications are mandatory.
    const [inAppAllowed, emailAllowed] = await Promise.all([
      allowsNotification(this.prisma, dto.recipientUserId, dto.category, 'inApp'),
      allowsNotification(this.prisma, dto.recipientUserId, dto.category, 'email'),
    ]);
    if (!inAppAllowed) {
      this.logger.log(
        `Withheld ${dto.category} notification for user ${dto.recipientUserId}: category switched off by the recipient.`,
      );
      return {
        notificationId: null,
        recipientUserId: dto.recipientUserId,
        category: dto.category,
        title: dto.title.trim(),
        suppressedByPreference: true,
        deliveries: [],
      };
    }
    // SMS rows were written here as 'Pending' and never sent. The worker sends SMS, from school events only.
    const channels = requestedChannels.filter((channel) => channel !== 'SMS' && (channel !== 'Email' || emailAllowed));

    const result = await this.prisma.$transaction(async (tx) => {
      // 3. Create Notification record
      const notification = await tx.notification.create({
        data: {
          recipientUserId: dto.recipientUserId,
          studentContextId: dto.studentContextId || null,
          category: dto.category,
          title: dto.title.trim(),
          body: dto.body.trim(),
        },
      });

      // 4. Create delivery channels
      const deliveries = channels.map((channel) => ({
        deliveryId: randomUUID() as string,
        channel: channel as string,
        status: channel === 'InApp' ? 'Delivered' : 'Pending', // InApp is instantly delivered to database
      }));
      if (deliveries.length > 0) {
        await tx.notificationDelivery.createMany({
          data: deliveries.map((d) => ({
            id: d.deliveryId,
            notificationId: notification.id,
            channel: d.channel,
            status: d.status,
            // ZERO-MOCK: an external delivery reference is only recorded once a
            // real provider acknowledges the message. Never fabricate one.
            providerMessageId: null,
          })),
        });
      }

      // 5. Audit log
      await this.audit.log(
        {
          actorUserId: senderUserId || 'SYSTEM',
          action: 'NOTIFICATION_DISPATCHED',
          entityType: 'Notification',
          entityId: notification.id,
          details: {
            recipientUserId: dto.recipientUserId,
            studentContextId: dto.studentContextId,
            category: dto.category,
            channels,
          },
        },
        tx,
      );

      this.logger.log(
        `Dispatched ${dto.category} notification ${notification.id} to user ${dto.recipientUserId} via ${channels.join(', ')}`,
      );

      return {
        notificationId: notification.id,
        recipientUserId: notification.recipientUserId,
        category: notification.category,
        title: notification.title,
        deliveries,
      };
    });
    this.realtime?.pushNotifications([result.recipientUserId]); // after commit
    // The Email channel used to stay 'Pending' forever: nothing sent it. It is sent after the commit, without
    // holding up the sender, and its row records what the mail server said.
    const emailDelivery = result.deliveries.find((d) => d.channel === 'Email');
    if (emailDelivery) void this.deliverEmail(emailDelivery.deliveryId, result.notificationId, dto, senderUserId);
    return result;
  }

  private async deliverEmail(deliveryId: string, notificationId: string, dto: DispatchNotificationDto, senderUserId?: string) {
    const markFailed = (reason: string) =>
      this.prisma.notificationDelivery
        .update({ where: { id: deliveryId }, data: { status: 'Failed', attemptedAt: new Date() } })
        .then(() => this.logger.warn(`Notification ${notificationId} email not delivered: ${reason}`))
        .catch(() => undefined);
    try {
      if (!this.mailer) return void (await markFailed('mail service unavailable'));
      const user = await this.prisma.userAccount.findUnique({
        where: { id: dto.recipientUserId },
        select: { email: true, person: { select: { primaryEmail: true, firstName: true, lastName: true } } },
      });
      const to = user?.email || user?.person?.primaryEmail || '';
      if (!this.mailer.isValidEmail(to)) return void (await markFailed('recipient has no valid email address'));
      const fullName = [user?.person?.firstName, user?.person?.lastName].filter(Boolean).join(' ') || 'Member of the Mafed Academy community';
      const res = await this.mailer.sendNotificationEmail({
        toEmail: to,
        fullName,
        category: dto.category,
        title: dto.title.trim(),
        body: dto.body.trim(),
        notificationId,
        triggeredByUserId: senderUserId,
      });
      if (!res.sent) return void (await markFailed(res.error || res.status));
      await this.prisma.notificationDelivery.update({
        where: { id: deliveryId },
        // 'Delivered' here means accepted by the mail server; the provider id proves it.
        data: { status: 'Delivered', providerMessageId: res.messageId?.slice(0, 120) ?? null, attemptedAt: new Date() },
      });
    } catch (err: any) {
      await markFailed(err?.message || 'unexpected error');
    }
  }

  /**
   * Broadcast an alert to all verified guardians of a student (TC-053, EV-11)
   */
  async dispatchStudentAlertToGuardians(
    studentId: string,
    category: NotificationCategory,
    title: string,
    body: string,
    channels: DeliveryChannel[] = ['InApp'],
  ) {
    const links = await this.prisma.parentStudentLink.findMany({
      where: {
        studentId,
        verificationStatus: 'Verified',
        notificationAccess: true,
        isActive: true,
      },
      include: {
        guardian: {
          include: {
            person: {
              include: {
                userAccount: true,
              },
            },
          },
        },
      },
    });

    // One notification per active guardian; they do not depend on each other.
    const userIds = links
      .map((link) => link.guardian.person.userAccount)
      .flatMap((user) => (user && user.status === 'Active' ? [user.id] : []));
    return Promise.all(
      userIds.map((recipientUserId) =>
        this.dispatchNotification({
          recipientUserId,
          studentContextId: studentId,
          category,
          title,
          body,
          channels,
        }),
      ),
    );
  }

  /**
   * Retrieve notifications for user
   */
  async getUserNotifications(userId: string, unreadOnly = false) {
    return await this.prisma.notification.findMany({
      where: {
        recipientUserId: userId,
        readAt: unreadOnly ? null : undefined,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /** Unread count for the header bell (index: recipient_user_id, read_at). */
  async getUnreadCount(userId: string) {
    const unreadCount = await this.prisma.notification.count({
      where: { recipientUserId: userId, readAt: null },
    });
    return { unreadCount };
  }

  /**
   * Mark notification as read
   */
  async markAsRead(notificationId: string, userId: string) {
    // Only the recipient's own notification is updated; when nothing matched, look up why.
    const [updated] = await this.prisma.notification.updateManyAndReturn({
      where: { id: notificationId, recipientUserId: userId },
      data: { readAt: new Date() },
    });
    if (updated) return updated;

    const notification = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });
    if (!notification) {
      throw Errors.notFound(`Notification ${notificationId} not found.`);
    }
    throw Errors.forbidden('Cannot mark another user notification as read.');
  }

  /**
   * Mark all notifications as read for user
   */
  async markAllAsRead(userId: string) {
    return await this.prisma.notification.updateMany({
      where: {
        recipientUserId: userId,
        readAt: null,
      },
      data: { readAt: new Date() },
    });
  }
}
