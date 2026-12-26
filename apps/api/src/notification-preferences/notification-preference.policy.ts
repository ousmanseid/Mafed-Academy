import { Logger } from '@nestjs/common';

/**
 * Notification preference policy (Part 4).
 *
 * Every notification the system creates carries one of the categories below (Notification.category).
 * Users may switch the optional categories off per channel; a missing preference row means "on".
 * Security notifications (account activation, credentials, password reset, security alerts) are
 * mandatory and can never be switched off.
 *
 * Enforcement points:
 * - In-app: every place that creates a Notification row asks `filterRecipientsByPreference` /
 *   `allowsNotification` first and skips recipients who switched the category off.
 * - Email: IamMailerService.sendMail asks `shouldSuppressEmailByPreference`, which maps the email's
 *   templateType to a category. Templates that are not listed in EMAIL_TEMPLATE_CATEGORIES (activation,
 *   password recovery, credentials, receipts, admissions, recruitment, ...) always send.
 *
 * The lookups fail open: if the preference table cannot be read (for example the migration has not
 * been applied yet) the notification is delivered and a warning is logged, so a preference outage
 * never silently drops school communication.
 */

export const NOTIFICATION_CATEGORIES = [
  'Academic',
  'Attendance',
  'Finance',
  'Announcement',
  'Security',
] as const;
export type NotificationCategoryKey = (typeof NOTIFICATION_CATEGORIES)[number];

export const OPTIONAL_NOTIFICATION_CATEGORIES = ['Academic', 'Attendance', 'Finance', 'Announcement'] as const;
export type OptionalNotificationCategory = (typeof OPTIONAL_NOTIFICATION_CATEGORIES)[number];

export const MANDATORY_NOTIFICATION_CATEGORIES = ['Security'] as const;

export type PreferenceChannel = 'inApp' | 'email';

/** Categories a guardian can get by SMS. Unlike the other channels, SMS is off until the guardian chooses it. */
export const SMS_NOTIFICATION_CATEGORIES: readonly string[] = ['Academic', 'Attendance', 'Finance', 'Announcement'];

export interface NotificationCategoryDefinition {
  key: NotificationCategoryKey;
  label: string;
  description: string;
  mandatory: boolean;
  channels: PreferenceChannel[];
}

export const NOTIFICATION_CATEGORY_DEFINITIONS: NotificationCategoryDefinition[] = [
  {
    key: 'Academic',
    label: 'Academic & work updates',
    description:
      'Registration, promotion, supplementary exams, results publication, graded assignments, marks workflow steps, teaching assignments, leave decisions and approval requests.',
    mandatory: false,
    channels: ['inApp', 'email'],
  },
  {
    key: 'Attendance',
    label: 'Attendance alerts',
    description: 'Absence and attendance-threshold alerts for you or your linked students.',
    mandatory: false,
    channels: ['inApp', 'email'],
  },
  {
    key: 'Finance',
    label: 'Fees & billing',
    description: 'Fee invoices and overdue payment reminders. Official receipts and refund decisions are always emailed.',
    mandatory: false,
    channels: ['inApp', 'email'],
  },
  {
    key: 'Announcement',
    label: 'Announcements & meetings',
    description:
      'School announcements, meetings at the school and recruitment alerts for staff. In an emergency the school can text every guardian.',
    mandatory: false,
    channels: ['inApp', 'email'],
  },
  {
    key: 'Security',
    label: 'Account & security',
    description:
      'Account activation, temporary credentials, password resets and security alerts. Always delivered.',
    mandatory: true,
    channels: ['inApp', 'email'],
  },
];

/**
 * Email templates that belong to an optional category. Any template not listed here is treated as a
 * mandatory/transactional email and is never suppressed.
 */
export const EMAIL_TEMPLATE_CATEGORIES: Readonly<Record<string, OptionalNotificationCategory>> = {
  FEE_INVOICE_ISSUED: 'Finance',
  OVERDUE_FEE_REMINDER: 'Finance',
  ATTENDANCE_ALERT: 'Attendance',
  EXAM_RESULTS_PUBLISHED: 'Academic',
  TEACHER_ASSIGNMENT_CREATED: 'Academic',
  TEACHER_ASSIGNMENT_REMOVED: 'Academic',
  NOTIFICATION_FINANCE: 'Finance',
  NOTIFICATION_ATTENDANCE: 'Attendance',
  NOTIFICATION_ACADEMIC: 'Academic',
  NOTIFICATION_ANNOUNCEMENT: 'Announcement',
  LEDGER_ADJUSTMENT_NOTICE: 'Finance',
  MARKS_WORKFLOW_NOTICE: 'Academic',
  TIMETABLE_PUBLISHED: 'Academic',
  ASSIGNMENT_GRADED: 'Academic',
  LEAVE_DECISION: 'Academic',
  BOARD_PACK_PUBLISHED: 'Announcement',
};

const OPTIONAL_SET: ReadonlySet<string> = new Set(OPTIONAL_NOTIFICATION_CATEGORIES);

export function isOptionalNotificationCategory(category: unknown): category is OptionalNotificationCategory {
  return typeof category === 'string' && OPTIONAL_SET.has(category);
}

export function emailTemplateCategory(templateType?: string | null): OptionalNotificationCategory | null {
  if (!templateType) return null;
  return EMAIL_TEMPLATE_CATEGORIES[templateType] ?? null;
}

/** Minimal client shape read by the helpers: a PrismaService or a test double. */
interface PreferenceLookupClient {
  notificationPreference?: {
    findMany: (args: any) => Promise<Array<{ userId: string }>>;
  };
  userAccount?: {
    findMany: (args: any) => Promise<Array<{ id: string }>>;
  };
}

const logger = new Logger('NotificationPreferences');

function asLookupClient(client: unknown): PreferenceLookupClient | null {
  return client && typeof client === 'object' ? (client as PreferenceLookupClient) : null;
}

function channelColumn(channel: PreferenceChannel): 'inApp' | 'email' {
  return channel === 'email' ? 'email' : 'inApp';
}

/**
 * Returns the recipients (deduplicated, order kept) who still want `category` on `channel`.
 * Mandatory and unknown categories always return every recipient.
 *
 * Pass the base PrismaService, not a transaction client: a failed read inside a Postgres
 * transaction would abort the caller's transaction.
 */
export async function filterRecipientsByPreference(
  client: unknown,
  userIds: Array<string | null | undefined>,
  category: string,
  channel: PreferenceChannel = 'inApp',
): Promise<string[]> {
  const unique = [...new Set(userIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (unique.length === 0 || !isOptionalNotificationCategory(category)) return unique;
  const delegate = asLookupClient(client)?.notificationPreference;
  if (!delegate || typeof delegate.findMany !== 'function') return unique;

  try {
    const muted = await delegate.findMany({
      where: { userId: { in: unique }, category, [channelColumn(channel)]: false },
      select: { userId: true },
      take: unique.length,
    });
    const mutedIds = new Set((muted ?? []).map((row) => row.userId));
    return unique.filter((id) => !mutedIds.has(id));
  } catch (err) {
    logger.warn(
      `Notification preferences unavailable; delivering ${category} ${channel} notifications to all recipients: ${
        (err as Error)?.message || err
      }`,
    );
    return unique;
  }
}

/** True when `userId` still wants `category` on `channel` (mandatory categories are always true). */
export async function allowsNotification(
  client: unknown,
  userId: string | null | undefined,
  category: string,
  channel: PreferenceChannel = 'inApp',
): Promise<boolean> {
  if (!userId) return false;
  const allowed = await filterRecipientsByPreference(client, [userId], category, channel);
  return allowed.length === 1;
}

/**
 * Decides whether an outgoing email must be withheld because its recipient switched the email's
 * category off. Emails are addressed by address, so the address is matched (case-insensitively) to
 * user accounts by login email or person email. The email is withheld only when at least one
 * account matches and every matching account switched the category off.
 */
export async function shouldSuppressEmailByPreference(
  client: unknown,
  toEmail: string,
  templateType?: string | null,
): Promise<{ suppress: boolean; category: OptionalNotificationCategory | null }> {
  const category = emailTemplateCategory(templateType);
  const address = String(toEmail || '').trim();
  if (!category || !address) return { suppress: false, category };
  const lookup = asLookupClient(client);
  const accountDelegate = lookup?.userAccount;
  if (
    !accountDelegate ||
    typeof accountDelegate.findMany !== 'function' ||
    typeof lookup?.notificationPreference?.findMany !== 'function'
  ) {
    return { suppress: false, category };
  }

  try {
    const accounts = await accountDelegate.findMany({
      where: {
        OR: [
          { email: { equals: address, mode: 'insensitive' } },
          { person: { primaryEmail: { equals: address, mode: 'insensitive' } } },
        ],
      },
      select: { id: true },
      take: 50,
    });
    const ids = [...new Set((accounts ?? []).map((a) => a.id))];
    if (ids.length === 0) return { suppress: false, category };
    const stillWanted = await filterRecipientsByPreference(client, ids, category, 'email');
    return { suppress: stillWanted.length === 0, category };
  } catch (err) {
    logger.warn(`Email preference check failed; sending anyway: ${(err as Error)?.message || err}`);
    return { suppress: false, category };
  }
}
