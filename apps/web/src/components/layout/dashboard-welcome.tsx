'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { describeUserRole, getUserFirstName, useAuthenticatedUser } from './authenticated-user-context';

export interface DashboardWelcomeProps {
  /** Optional controls shown on the right (refresh, primary actions). */
  actions?: React.ReactNode;
  /** Optional factual context line under the greeting (e.g. linked section, term). */
  meta?: React.ReactNode;
  className?: string;
}

/**
 * Personal greeting shown at the top of every actor dashboard. The name and role come from the
 * server-verified session user provided by the authenticated console shell.
 */
export function DashboardWelcome({ actions, meta, className }: DashboardWelcomeProps) {
  const user = useAuthenticatedUser();
  const firstName = getUserFirstName(user);
  const roleLabel = describeUserRole(user);

  return (
    <div className={cn('flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4', className)}>
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-heading tracking-tight">
          {firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
        </h1>
        {(roleLabel || meta) && (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            {roleLabel && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-stitch-primary-50 text-stitch-primary text-xs font-semibold border border-stitch-primary-200">
                {roleLabel}
              </span>
            )}
            {meta}
          </div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
