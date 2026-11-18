'use client';

import React from 'react';
import { Card } from '../../ui/card';
import { cn } from '../../../lib/utils';
import { TrendingUp, Users, Shield, AlertCircle, RefreshCw, Lock } from 'lucide-react';

export interface DailyActivity {
  dayLabel: string;
  dateStr: string;
  successful: number;
  failed: number;
}

export interface AccountDistribution {
  active: number;
  pending: number;
  locked: number;
  inactive: number;
}

export interface ActivityChartsProps {
  activityData?: DailyActivity[];
  distribution?: AccountDistribution;
  uiState?: 'success' | 'loading' | 'empty' | 'error' | 'unauthorized' | 'partial';
  errorMessage?: string;
  onRetry?: () => void;
  className?: string;
}

const DEFAULT_14D_ACTIVITY: DailyActivity[] = [
  { dayLabel: '06', dateStr: 'Nov 06', successful: 210, failed: 2 },
  { dayLabel: '07', dateStr: 'Nov 07', successful: 340, failed: 4 },
  { dayLabel: '08', dateStr: 'Nov 08', successful: 410, failed: 1 },
  { dayLabel: '09', dateStr: 'Nov 09', successful: 380, failed: 5 },
  { dayLabel: '10', dateStr: 'Nov 10', successful: 490, failed: 3 },
  { dayLabel: '11', dateStr: 'Nov 11', successful: 120, failed: 0 },
  { dayLabel: '12', dateStr: 'Nov 12', successful: 95, failed: 0 },
  { dayLabel: '13', dateStr: 'Nov 13', successful: 512, failed: 6 },
  { dayLabel: '14', dateStr: 'Nov 14', successful: 530, failed: 2 },
  { dayLabel: '15', dateStr: 'Nov 15', successful: 480, failed: 1 },
  { dayLabel: '16', dateStr: 'Nov 16', successful: 460, failed: 3 },
  { dayLabel: '17', dateStr: 'Nov 17', successful: 520, failed: 4 },
  { dayLabel: '18', dateStr: 'Nov 18', successful: 110, failed: 1 },
  { dayLabel: '19', dateStr: 'Nov 19', successful: 495, failed: 2 },
];

const DEFAULT_DISTRIBUTION: AccountDistribution = {
  active: 1394,
  pending: 64,
  locked: 6,
  inactive: 18,
};

export const SuperAdminActivityCharts: React.FC<ActivityChartsProps> = ({
  activityData = DEFAULT_14D_ACTIVITY,
  distribution = DEFAULT_DISTRIBUTION,
  uiState = 'success',
  errorMessage,
  onRetry,
  className,
}) => {
  if (uiState === 'loading') {
    return (
      <div className={cn('grid grid-cols-1 lg:grid-cols-3 gap-6', className)}>
        <Card className="lg:col-span-2 p-6 animate-pulse bg-white border-stitch-border">
          <div className="h-5 w-48 bg-slate-200 rounded mb-4" />
          <div className="h-64 bg-slate-100 rounded-xl" />
        </Card>
        <Card className="p-6 animate-pulse bg-white border-stitch-border">
          <div className="h-5 w-36 bg-slate-200 rounded mb-4" />
          <div className="h-44 w-44 rounded-full bg-slate-100 mx-auto mb-4" />
          <div className="space-y-2">
            <div className="h-4 bg-slate-100 rounded" />
            <div className="h-4 bg-slate-100 rounded" />
          </div>
        </Card>
      </div>
    );
  }

  if (uiState === 'error') {
    return (
      <Card className="p-6 bg-red-50 border-red-200 text-center">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
        <h4 className="text-sm font-bold text-red-900">Sign-in telemetry unavailable</h4>
        <p className="text-xs text-red-700 mt-1 mb-3">{errorMessage || 'Unable to aggregate authentication telemetry.'}</p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        )}
      </Card>
    );
  }

  if (uiState === 'unauthorized') {
    return (
      <Card className="p-6 bg-amber-50 border-amber-200 text-center">
        <Lock className="w-8 h-8 text-amber-600 mx-auto mb-2" />
        <h4 className="text-sm font-bold text-amber-900">Restricted Security Telemetry</h4>
        <p className="text-xs text-amber-700 mt-1">Sign-in history requires ACT-01 super administrator authorization.</p>
      </Card>
    );
  }

  const maxLogins = Math.max(...activityData.map((d) => d.successful + d.failed), 100);
  const totalLogins = activityData.reduce((sum, d) => sum + d.successful, 0);
  const totalFailures = activityData.reduce((sum, d) => sum + d.failed, 0);

  const totalAccounts =
    distribution.active + distribution.pending + distribution.locked + distribution.inactive;
  const activePct = Math.round((distribution.active / totalAccounts) * 100);
  const pendingPct = Math.round((distribution.pending / totalAccounts) * 100);
  const lockedPct = Math.round((distribution.locked / totalAccounts) * 100);
  const inactivePct = 100 - (activePct + pendingPct + lockedPct);

  return (
    <div className={cn('grid grid-cols-1 lg:grid-cols-3 gap-6', className)}>
      {/* 14-Day Authentication Activity Bar Chart */}
      <Card className="lg:col-span-2 p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-stitch-gold-700" />
              14-Day Authentication & Sign-in Activity
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Daily successful logins vs failed authentication attempts across all portals
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <div className="flex items-center gap-1.5 text-slate-700">
              <span className="w-3 h-3 rounded-sm bg-stitch-primary inline-block" />
              <span>Success ({totalLogins.toLocaleString()})</span>
            </div>
            <div className="flex items-center gap-1.5 text-red-600">
              <span className="w-3 h-3 rounded-sm bg-red-500 inline-block" />
              <span>Failed ({totalFailures})</span>
            </div>
          </div>
        </div>

        {/* SVG/CSS Bar Graph */}
        <div className="pt-6">
          <div className="h-56 flex items-end gap-1.5 sm:gap-2.5 px-2">
            {activityData.map((item, idx) => {
              const successHeightPct = Math.round((item.successful / maxLogins) * 100);
              const failedHeightPct = Math.round((item.failed / maxLogins) * 100);

              return (
                <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end group relative">
                  {/* Tooltip on Hover */}
                  <div className="absolute -top-12 z-20 hidden group-hover:flex flex-col items-center bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-lg pointer-events-none whitespace-nowrap">
                    <span className="font-bold">{item.dateStr}</span>
                    <span>
                      {item.successful} ok · {item.failed} err
                    </span>
                  </div>

                  {/* Failed Logins bar component (red top) */}
                  {item.failed > 0 && (
                    <div
                      style={{ height: `${Math.max(failedHeightPct, 4)}%` }}
                      className="w-full bg-red-500 rounded-t-xs transition-all duration-300"
                    />
                  )}

                  {/* Successful Logins bar component (stitch green) */}
                  <div
                    style={{ height: `${Math.max(successHeightPct, 2)}%` }}
                    className="w-full bg-stitch-primary hover:bg-stitch-primary-600 rounded-t-xs transition-all duration-300"
                  />

                  {/* Day Label */}
                  <span className="text-[10px] font-mono font-medium text-slate-400 mt-2 truncate">
                    {item.dayLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Account Status Distribution Donut & Breakdown */}
      <Card className="p-6 bg-white border-stitch-border flex flex-col justify-between">
        <div>
          <div className="pb-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-stitch-gold-700" />
              Account Status Breakdown
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Directory distribution across {totalAccounts.toLocaleString()} total profiles
            </p>
          </div>

          {/* Graphical Donut Representation */}
          <div className="my-6 flex items-center justify-center">
            <div className="relative w-36 h-36 rounded-full flex items-center justify-center shadow-inner">
              {/* Conic gradient donut */}
              <div
                className="w-full h-full rounded-full"
                style={{
                  background: `conic-gradient(
                    #0C3B2E 0% ${activePct}%,
                    #D99B26 ${activePct}% ${activePct + pendingPct}%,
                    #EF4444 ${activePct + pendingPct}% ${activePct + pendingPct + lockedPct}%,
                    #94A3B8 ${activePct + pendingPct + lockedPct}% 100%
                  )`,
                }}
              />
              <div className="absolute w-24 h-24 rounded-full bg-white flex flex-col items-center justify-center shadow-xs">
                <span className="text-xl font-extrabold text-slate-900 font-heading">
                  {activePct}%
                </span>
                <span className="text-[10px] uppercase font-bold text-slate-400">Active</span>
              </div>
            </div>
          </div>

          {/* Breakdown Legend */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-stitch-primary" />
                <span className="font-semibold text-slate-700">Active Accounts</span>
              </div>
              <span className="font-mono font-bold text-slate-900">
                {distribution.active.toLocaleString()}
              </span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-lg bg-amber-50/60">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-stitch-gold" />
                <span className="font-semibold text-amber-900">Pending Verification</span>
              </div>
              <span className="font-mono font-bold text-amber-900">{distribution.pending}</span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-lg bg-red-50/60">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                <span className="font-semibold text-red-900">Locked / Suspended</span>
              </div>
              <span className="font-mono font-bold text-red-900">{distribution.locked}</span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                <span className="font-semibold text-slate-600">Archived / Inactive</span>
              </div>
              <span className="font-mono font-bold text-slate-600">{distribution.inactive}</span>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <Shield className="w-3.5 h-3.5 text-emerald-600" />
            SC-02 Lockout Protection Active
          </span>
          <span className="font-semibold text-slate-700">5 Attempts Max</span>
        </div>
      </Card>
    </div>
  );
};
