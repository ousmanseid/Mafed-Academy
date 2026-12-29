import { ActorCode, PasswordSchema, getActorDisplayName } from '@mafed/shared';

/**
 * Pure logic for the unified, role-aware profile page (/profile and every /<role>/profile route).
 * Kept free of React so it can be unit tested directly.
 */

export const PROFILE_TABS = ['personal', 'password', 'security', 'notifications', 'signature'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

export const PROFILE_TAB_LABELS: Record<ProfileTab, string> = {
  personal: 'Personal information',
  password: 'Change password',
  security: 'Account & security',
  notifications: 'Notification preferences',
  signature: 'My signature',
};

/** Staff whose approval is printed on documents: they keep their signature in their profile. */
const SIGNERS: ReadonlySet<string> = new Set([ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_07, ActorCode.ACT_10]);
export const profileTabsFor = (roles: ReadonlyArray<string | null | undefined>): ProfileTab[] =>
  PROFILE_TABS.filter((tab) => tab !== 'signature' || roles.some((r) => SIGNERS.has(r ?? '')));

/** Reads ?tab= (case-insensitive); anything unknown falls back to the personal tab. */
export function resolveProfileTab(value: string | null | undefined): ProfileTab {
  const normalized = String(value ?? '').trim().toLowerCase();
  return (PROFILE_TABS as readonly string[]).includes(normalized) ? (normalized as ProfileTab) : 'personal';
}

/** The URL for a tab on the current profile route, keeping any other query parameters. */
export function profileTabHref(pathname: string, search: string, tab: ProfileTab): string {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  params.set('tab', tab);
  return `${pathname || '/profile'}?${params.toString()}`;
}

export type ProfileAudience = 'staff' | 'teacher' | 'guardian' | 'student';

const TEACHER_ACTORS: ReadonlySet<string> = new Set([ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10]);

/** Which role-specific sections the unified page shows for an actor. */
export function profileAudienceFor(actorCode: string | null | undefined): ProfileAudience {
  if (actorCode === ActorCode.ACT_11) return 'student';
  if (actorCode === ActorCode.ACT_12) return 'guardian';
  if (actorCode && TEACHER_ACTORS.has(actorCode)) return 'teacher';
  return 'staff';
}

/** Readable role name for the account (never the raw actor code). */
export function profileRoleName(actorCode: string | null | undefined, roleTitle?: string | null): string {
  const name = getActorDisplayName(actorCode, '');
  if (name) return name;
  const title = String(roleTitle ?? '').trim();
  return title && !/^ACT[-_ ]?\d+$/i.test(title) ? title : 'User';
}

/** Readable names for every role code the account holds, deduplicated, primary first. */
export function profileRoleNames(actorCode: string | null | undefined, roles?: string[] | null): string[] {
  const names = [actorCode, ...(roles ?? [])]
    .filter((code): code is string => typeof code === 'string' && code.length > 0)
    .map((code) => getActorDisplayName(code, ''))
    .filter(Boolean);
  return [...new Set(names)];
}

export function initialsOf(name: string | null | undefined): string {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : '';
  return `${first}${last}`.toUpperCase();
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/**
 * Client-side check of a password change before it is sent. The server re-validates everything and
 * verifies the current password; this only gives immediate feedback using the same shared policy.
 */
export function validatePasswordChange(input: PasswordChangeInput): string | null {
  if (!input.currentPassword) return 'Enter your current password.';
  const policy = PasswordSchema.safeParse(input.newPassword);
  if (!policy.success) return policy.error.issues[0]?.message || 'The new password does not meet the password policy.';
  if (input.newPassword === input.currentPassword) return 'New password must be different from your current password.';
  if (input.newPassword !== input.confirmPassword) return 'Password confirmation does not match.';
  return null;
}

export const PASSWORD_POLICY_HINTS = [
  'At least 12 characters',
  'An uppercase and a lowercase letter',
  'A number',
  'A special character',
];

export type NotificationChannelKey = 'inApp' | 'email' | 'sms';

export interface NotificationPreferenceItem {
  category: string;
  label: string;
  description: string;
  mandatory: boolean;
  channels: NotificationChannelKey[];
  inApp: boolean;
  email: boolean;
  /** Only guardians have the 'sms' channel. */
  sms?: boolean;
}

/** Applies a single toggle; mandatory categories never change. */
export function togglePreference(
  items: NotificationPreferenceItem[],
  category: string,
  channel: NotificationChannelKey,
  value: boolean,
): NotificationPreferenceItem[] {
  return items.map((item) =>
    item.category === category && !item.mandatory ? { ...item, [channel]: value } : item,
  );
}

/** The PUT body for the optional categories (the server rejects attempts to turn mandatory ones off). */
export function preferencesPayload(items: NotificationPreferenceItem[]) {
  return {
    preferences: items
      .filter((item) => !item.mandatory)
      .map((item) => ({
        category: item.category,
        inApp: item.inApp,
        email: item.email,
        ...(item.channels.includes('sms') ? { sms: Boolean(item.sms) } : {}),
      })),
  };
}

export function preferencesEqual(a: NotificationPreferenceItem[], b: NotificationPreferenceItem[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, i) => {
    const other = b[i];
    return !!other && other.category === item.category && other.inApp === item.inApp && other.email === item.email && other.sms === item.sms;
  });
}

/** Pulls a readable message out of an API error body. */
export function apiErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== 'object') return fallback;
  const b = body as Record<string, any>;
  if (typeof b.error === 'string') return b.error;
  if (b.error && typeof b.error.message === 'string') return b.error.message;
  if (typeof b.message === 'string') return b.message;
  return fallback;
}
