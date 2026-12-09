'use client';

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

/** First given name of the account holder, taken from the verified account name. */
export function getUserFirstName(user: Pick<AuthenticatedUser, 'name' | 'firstName'> | null | undefined): string {
  if (!user) return '';
  const explicit = user.firstName?.trim();
  if (explicit) return explicit;
  return (user.name || '').trim().split(/\s+/)[0] || '';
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
