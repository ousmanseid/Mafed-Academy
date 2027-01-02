'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import { cn } from '@/lib/utils';
import { describeUserRole, useAuthenticatedUser } from './authenticated-user-context';
import { WelcomeMessage } from './welcome-message';

export interface DashboardWelcomeProps {
  /** Optional controls shown on the right (refresh, primary actions). */
  actions?: React.ReactNode;
  /** Optional factual context line under the greeting (e.g. linked section, term). */
  meta?: React.ReactNode;
  className?: string;
  /** The role's own sign and colour beside the greeting, so each dashboard is recognised at once. */
  icon?: React.ElementType;
  accent?: keyof typeof ACCENT;
}

const ACCENT = {
  blue: 'bg-[#e8f1fc] text-[#1b5296]',
  green: 'bg-emerald-50 text-emerald-800',
  bronze: 'bg-[#f8efe6] text-[#7d5228]',
  violet: 'bg-violet-100 text-violet-900',
  teal: 'bg-teal-50 text-teal-900',
  rose: 'bg-rose-50 text-rose-900',
  amber: 'bg-amber-100 text-amber-900',
  cyan: 'bg-cyan-50 text-cyan-900',
  slate: 'bg-slate-200 text-slate-800',
  navy: 'bg-[#0B1843] text-white',
} as const;

/**
 * Personal greeting shown at the top of every actor dashboard. The name and role come from the
 * server-verified session user provided by the authenticated console shell.
 */
export function DashboardWelcome({ actions, meta, className, icon: Icon, accent = 'blue' }: DashboardWelcomeProps) {
  const tr = useT();
  const user = useAuthenticatedUser();
  const roleLabel = tr(describeUserRole(user));

  return (
    <div className={cn('flex flex-col sm:flex-row sm:flex-wrap sm:items-end sm:justify-between gap-4', className)}>
      <div className="flex min-w-0 items-center gap-4 sm:flex-1 sm:basis-80">
        {Icon && (
          <span className={cn('hidden h-14 w-14 shrink-0 items-center justify-center rounded-xl sm:flex', ACCENT[accent])} aria-hidden="true">
            <Icon className="h-7 w-7" />
          </span>
        )}
        <div className="min-w-0">
          <WelcomeMessage className="text-[22px] leading-tight sm:text-3xl font-extrabold break-words text-slate-900 font-heading tracking-tight" />
          {(roleLabel || meta) && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              {roleLabel && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-stitch-primary-50 text-stitch-primary text-xs font-semibold border border-stitch-primary-200">
                  {tr(roleLabel)}
                </span>
              )}
              {meta}
            </div>
          )}
        </div>
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
