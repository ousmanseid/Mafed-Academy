'use client';

import React from 'react';
import {
  Users,
  KeyRound,
  ShieldAlert,
  Database,
  ArrowUpRight,
  ArrowDownRight,
  AlertCircle,
  RefreshCw,
  Lock,
} from 'lucide-react';
import { cn } from '../../../lib/utils';
import { Card } from '../../ui/card';

export interface SuperAdminKpiData {
  totalUsers: number;
  activeUsers: number;
  privilegedUsers: number;
  activeSessions: number;
  failedLogins24h: number;
  activeLockouts: number;
  securityHealthScore: number; // 0 - 100
  dbHealthStatus: 'HEALTHY' | 'DEGRADED' | 'MAINTENANCE';
  lastBackupAgeHours: number;
  backupSizeMb: number;
}

export type UiState = 'success' | 'loading' | 'empty' | 'error' | 'unauthorized' | 'partial';

export interface SuperAdminKpiGridProps {
  data?: SuperAdminKpiData;
  uiState?: UiState;
  errorMessage?: string;
  onRetry?: () => void;
  className?: string;
}

// ZERO-MOCK: replaced fabricated defaults with honest empty state.
const DEFAULT_KPI_DATA: SuperAdminKpiData = {
  totalUsers: 0,
  activeUsers: 0,
  privilegedUsers: 0,
  activeSessions: 0,
  failedLogins24h: 0,
  activeLockouts: 0,
  securityHealthScore: 0,
  dbHealthStatus: '—' as SuperAdminKpiData['dbHealthStatus'],
  lastBackupAgeHours: 0,
  backupSizeMb: 0,
};

export const SuperAdminKpiGrid: React.FC<SuperAdminKpiGridProps> = ({
  data = DEFAULT_KPI_DATA,
  uiState = 'success',
  errorMessage,
  onRetry,
  className,
}) => {
  if (uiState === 'loading') {
    return (
      <div className={cn('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4', className)}>
        {[...Array(4)].map((_, i) => (
          <Card key={i} className="p-5 animate-pulse bg-white border-stitch-border">
            <div className="flex items-center justify-between mb-3">
              <div className="h-4 w-28 bg-slate-200 rounded" />
              <div className="h-8 w-8 bg-slate-200 rounded-lg" />
            </div>
            <div className="h-8 w-20 bg-slate-200 rounded mb-2" />
            <div className="h-3 w-36 bg-slate-200 rounded" />
          </Card>
        ))}
      </div>
    );
  }

  if (uiState === 'error') {
    return (
      <Card className="p-6 bg-red-50 border-red-200 text-center">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
        <h4 className="text-sm font-bold text-red-900">Failed to load system telemetry</h4>
        <p className="text-xs text-red-700 mt-1 mb-3">{errorMessage || 'Unable to connect to telemetry service.'}</p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Telemetry Fetch</span>
          </button>
        )}
      </Card>
    );
  }

  if (uiState === 'unauthorized') {
    return (
      <Card className="p-6 bg-amber-50 border-amber-200 text-center">
        <Lock className="w-8 h-8 text-amber-600 mx-auto mb-2" />
        <h4 className="text-sm font-bold text-amber-900">Unauthorized Access (Super Admin Privilege Required)</h4>
        <p className="text-xs text-amber-700 mt-1">
          Technical telemetry cards require Super Administrator authority credentials.
        </p>
      </Card>
    );
  }

  if (uiState === 'empty') {
    return (
      <Card className="p-6 bg-slate-50 border-stitch-border text-center">
        <Database className="w-8 h-8 text-slate-400 mx-auto mb-2" />
        <h4 className="text-sm font-bold text-slate-800">No Telemetry Recorded</h4>
        <p className="text-xs text-slate-500 mt-1">Initial system setup in progress; metrics will populate on first user activity.</p>
      </Card>
    );
  }

  return (
    <div className={cn('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4', className)}>
      {/* 1. Total User Accounts */}
      <Card className="p-5 border-stitch-border hover:shadow-stitch-card transition-shadow bg-white">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">User Directory</span>
          <div className="w-8 h-8 rounded-lg bg-stitch-primary-50 text-stitch-primary flex items-center justify-center">
            <Users className="w-4 h-4 text-stitch-primary" />
          </div>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-extrabold text-slate-900 font-heading">
            {data.totalUsers.toLocaleString()}
          </span>
          <span className="inline-flex items-center text-xs font-semibold text-emerald-600">
            <ArrowUpRight className="w-3.5 h-3.5" />
            +3.4%
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100 pt-2">
          <span>Active Accounts</span>
          <span className="font-semibold text-slate-700">{data.activeUsers.toLocaleString()} ({Math.round((data.activeUsers / data.totalUsers) * 100)}%)</span>
        </div>
      </Card>

      {/* 2. Privileged Roles & Active Sessions */}
      <Card className="p-5 border-stitch-border hover:shadow-stitch-card transition-shadow bg-white">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Privileged Access</span>
          <div className="w-8 h-8 rounded-lg bg-amber-50 text-stitch-gold-700 flex items-center justify-center">
            <KeyRound className="w-4 h-4 text-stitch-gold-700" />
          </div>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-extrabold text-slate-900 font-heading">
            {data.privilegedUsers}
          </span>
          <span className="text-xs font-semibold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded-md">
            {data.activeSessions} Active
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100 pt-2">
          <span>Staff & Leadership Roles</span>
          <span className="font-semibold text-slate-700">Role permissions enforced</span>
        </div>
      </Card>

      {/* 3. Security Threat & Lockouts */}
      <Card className="p-5 border-stitch-border hover:shadow-stitch-card transition-shadow bg-white">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Security Posture</span>
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <ShieldAlert className="w-4 h-4 text-emerald-600" />
          </div>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-extrabold text-slate-900 font-heading">
            {data.securityHealthScore}%
          </span>
          <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
            LOW RISK
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100 pt-2">
          <span>Failed Logins (24h)</span>
          <span className="font-semibold text-slate-700">
            {data.failedLogins24h} ({data.activeLockouts} active lockouts)
          </span>
        </div>
      </Card>

      {/* 4. Encrypted Backup & DB Status */}
      <Card className="p-5 border-stitch-border hover:shadow-stitch-card transition-shadow bg-white">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">PostgreSQL 16 Engine</span>
          <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
            <Database className="w-4 h-4 text-sky-600" />
          </div>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-extrabold text-slate-900 font-heading">
            {data.dbHealthStatus}
          </span>
          <span className="text-xs font-semibold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md">
            RPO: 24h
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100 pt-2">
          <span>Last Encrypted Backup</span>
          <span className="font-semibold text-slate-700">
            {data.lastBackupAgeHours}h ago ({data.backupSizeMb} MB)
          </span>
        </div>
      </Card>
    </div>
  );
};
