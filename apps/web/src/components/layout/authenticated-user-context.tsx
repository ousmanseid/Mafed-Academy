'use client';

import { translator, type Translate } from '@/lib/i18n';
import React, { createContext, useContext } from 'react';
import { ActorCode, getActorDisplayName } from '@mafed/shared';
import type { AuthenticatedUser } from './authenticated-layout';

const AuthenticatedUserContext = createContext<AuthenticatedUser | null>(null);

export function AuthenticatedUserProvider({
  user,
  children,
}: {
  user: AuthenticatedUser;
  children: React.ReactNode;
}) {
  return <AuthenticatedUserContext.Provider value={user}>{children}</AuthenticatedUserContext.Provider>;
}

/** The server-verified session user of the authenticated console, or null outside the console shell. */
export function useAuthenticatedUser(): AuthenticatedUser | null {
  return useContext(AuthenticatedUserContext);
}

/**
 * True for values that are account identifiers rather than a person's name: actor codes (ACT-04),
 * usernames (e2e.registrar, john_doe), e-mail addresses or numbers.
 */
function looksLikeIdentifier(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  if (/^ACT[-_ ]?\d+$/i.test(v)) return true;
  if (/[@._\d]/.test(v)) return true;
  return false;
}

/**
 * First given name of the account holder, from the server-verified profile (person.first_name, or the
 * first word of the full person name). Returns '' when the account has no real person name, so the
 * greeting never shows a username or an actor code such as ACT-04.
 */
export function getUserFirstName(
  user: Pick<AuthenticatedUser, 'name' | 'firstName'> & { username?: string } | null | undefined,
): string {
  if (!user) return '';
  const explicit = user.firstName?.trim();
  if (explicit && !looksLikeIdentifier(explicit)) return explicit;
  const fullName = (user.name || '').trim();
  // The server falls back to the username when the account has no person name.
  if (!fullName || (user.username && fullName.toLowerCase() === user.username.trim().toLowerCase())) return '';
  const first = fullName.split(/\s+/)[0] || '';
  return looksLikeIdentifier(first) ? '' : first;
}

/** The dashboard greeting for the signed-in account: "Welcome back, Ousman!" (or "Welcome back!"). */
export function getWelcomeMessage(user: Parameters<typeof getUserFirstName>[0], tr: Translate = translator(null)): string {
  const firstName = getUserFirstName(user);
  return firstName ? tr('Welcome back, {0}!', [firstName]) : tr('Welcome back!');
}

function isAppointmentActiveNow(apt: NonNullable<AuthenticatedUser['appointments']>[number], now = Date.now()) {
  if (apt.status !== 'Active') return false;
  if (apt.startDate) {
    const startMs = Date.parse(apt.startDate);
    if (!Number.isNaN(startMs) && startMs > now) return false;
  }
  if (apt.endDate) {
    const normalizedEnd = /^\d{4}-\d{2}-\d{2}$/.test(apt.endDate) ? `${apt.endDate}T23:59:59.999Z` : apt.endDate;
    const endMs = Date.parse(normalizedEnd);
    if (!Number.isNaN(endMs) && endMs < now) return false;
  }
  return true;
}

/**
 * Readable role label for the signed-in account, derived from the actor code (never the raw code).
 * Teachers holding an active Department Head / Head of Grade appointment get it appended.
 */
export function describeUserRole(
  user: Pick<AuthenticatedUser, 'actorCode' | 'appointments'> | null | undefined,
): string {
  if (!user) return '';
  const base = getActorDisplayName(user.actorCode);
  const isTeacherPortalUser =
    user.actorCode === ActorCode.ACT_08 || user.actorCode === ActorCode.ACT_09 || user.actorCode === ActorCode.ACT_10;
  if (!isTeacherPortalUser) return base;
  const extras = new Set<string>();
  for (const apt of user.appointments ?? []) {
    if (!isAppointmentActiveNow(apt)) continue;
    if (apt.appointmentType === 'DepartmentHead') extras.add(getActorDisplayName(ActorCode.ACT_09));
    if (apt.appointmentType === 'HeadOfGrade') extras.add(getActorDisplayName(ActorCode.ACT_10));
  }
  const teacher = getActorDisplayName(ActorCode.ACT_08);
  return extras.size ? [teacher, ...extras].join(' · ') : base;
}
