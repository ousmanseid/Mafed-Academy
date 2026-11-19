'use client';

import React, { useState } from 'react';
import { Card } from '../../ui/card';
import { Badge } from '../../ui/badge';
import { cn } from '../../../lib/utils';
import {
  ShieldAlert,
  Database,
  HardDrive,
  Activity,
  Unlock,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RotateCcw,
  Server,
  Lock,
} from 'lucide-react';

export interface LockedUserRecord {
  id: string;
  email: string;
  name: string;
  actorCode: string;
  failedAttempts: number;
  ipAddress: string;
  lockedAt: string;
  unlocksAt: string;
}

export interface BackupStatus {
  lastBackupTimestamp: string;
  sizeMb: number;
  checksumSha256: string;
  targetStorage: string;
  retentionDays: number;
  rpoHours: number;
  lastRestoreDrill: string;
  lastDrillStatus: 'PASSED' | 'FAILED';
}

export interface SystemHealthPanelProps {
  lockedUsers?: LockedUserRecord[];
  backupStatus?: BackupStatus;
  uiState?: 'success' | 'loading' | 'empty' | 'error' | 'unauthorized' | 'partial';
  onUnlockUser?: (userId: string) => void;
  onTriggerBackup?: () => void;
  className?: string;
}

const DEFAULT_LOCKED_USERS: LockedUserRecord[] = [
  {
    id: 'usr-lock-01',
    email: 'kidanemariam@example.com',
    name: 'Kidanemariam Tesfaye',
    actorCode: 'ACT-08',
    failedAttempts: 5,
    ipAddress: '197.156.104.22',
    lockedAt: '10 mins ago',
    unlocksAt: '20 mins remaining',
  },
  {
    id: 'usr-lock-02',
    email: 'almaz.kebede@example.com',
    name: 'Almaz Kebede',
    actorCode: 'ACT-12',
    failedAttempts: 6,
    ipAddress: '196.188.241.11',
    lockedAt: '25 mins ago',
    unlocksAt: '5 mins remaining',
  },
];

const DEFAULT_BACKUP_STATUS: BackupStatus = {
  lastBackupTimestamp: 'Today, 02:00 AM (2.5h ago)',
  sizeMb: 412.8,
  checksumSha256: '9f83a01d84e27fbc...61bc93',
  targetStorage: 'Encrypted S3 (eu-west-1 / Bole Replica)',
  retentionDays: 30,
  rpoHours: 24,
  lastRestoreDrill: '2026-11-15 (Passed Integrity Verification)',
  lastDrillStatus: 'PASSED',
};

export const SuperAdminSystemHealthPanel: React.FC<SystemHealthPanelProps> = ({
  lockedUsers = DEFAULT_LOCKED_USERS,
  backupStatus = DEFAULT_BACKUP_STATUS,
  uiState = 'success',
  onUnlockUser,
  onTriggerBackup,
  className,
}) => {
  const [unlockedList, setUnlockedList] = useState<string[]>([]);
  const [isBackingUp, setIsBackingUp] = useState(false);

  const handleUnlock = (id: string) => {
    setUnlockedList((prev) => [...prev, id]);
    if (onUnlockUser) onUnlockUser(id);
  };

  const handleManualBackup = () => {
    setIsBackingUp(true);
    if (onTriggerBackup) onTriggerBackup();
    setTimeout(() => setIsBackingUp(false), 2000);
  };

  if (uiState === 'loading') {
    return (
      <div className={cn('grid grid-cols-1 lg:grid-cols-2 gap-6', className)}>
        <Card className="p-6 animate-pulse bg-white border-stitch-border">
          <div className="h-5 w-44 bg-slate-200 rounded mb-4" />
          <div className="h-48 bg-slate-100 rounded" />
        </Card>
        <Card className="p-6 animate-pulse bg-white border-stitch-border">
          <div className="h-5 w-44 bg-slate-200 rounded mb-4" />
          <div className="h-48 bg-slate-100 rounded" />
        </Card>
      </div>
    );
  }

  const activeLockouts = lockedUsers.filter((u) => !unlockedList.includes(u.id));

  return (
    <div className={cn('grid grid-cols-1 lg:grid-cols-2 gap-6', className)}>
      {/* Panel 1: Security Lockout Management (SC-02) */}
      <Card className="p-6 bg-white border-stitch-border flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-red-500" />
                Active Account Lockouts (SC-02)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Accounts locked due to exceeding 5 consecutive authentication failures
              </p>
            </div>
            <span className="text-xs font-bold text-red-700 bg-red-50 px-2.5 py-1 rounded-full">
              {activeLockouts.length} Active
            </span>
          </div>

          {/* Table / List */}
          <div className="mt-4 space-y-3">
            {activeLockouts.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <span className="font-semibold text-slate-700">Zero Active Account Lockouts</span>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  All user accounts are currently clear of authentication thresholds.
                </p>
              </div>
            ) : (
              activeLockouts.map((user) => (
                <div
                  key={user.id}
                  className="p-3.5 rounded-xl border border-red-100 bg-red-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{user.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 font-mono font-bold text-slate-700">
                        {user.actorCode}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-2">
                      <span>{user.email}</span>
                      <span>•</span>
                      <span className="font-mono text-slate-600">IP: {user.ipAddress}</span>
                    </div>
                    <div className="text-[10px] text-red-600 font-medium flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>
                        Locked {user.lockedAt} ({user.unlocksAt})
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleUnlock(user.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 font-bold text-xs hover:bg-red-500 hover:text-white transition-colors shrink-0 shadow-xs"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Unlock Account</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span>Automatic unlock window: 30 minutes</span>
          <span className="font-mono">BR-029 Security Rule</span>
        </div>
      </Card>

      {/* Panel 2: Encrypted Backups & Disaster Recovery */}
      <Card className="p-6 bg-white border-stitch-border flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-stitch-gold-700" />
                Encrypted Backup & Recovery Status
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Automated PostgreSQL 16 database dumps with AES-256 GCM encryption
              </p>
            </div>
            <button
              type="button"
              disabled={isBackingUp}
              onClick={handleManualBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stitch-primary text-white font-bold text-xs hover:bg-stitch-primary-600 transition-colors disabled:opacity-60"
            >
              <RotateCcw className={cn('w-3.5 h-3.5', isBackingUp && 'animate-spin')} />
              <span>{isBackingUp ? 'Triggering...' : 'Backup Now'}</span>
            </button>
          </div>

          {/* Backup Details */}
          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50">
              <span className="text-slate-500 font-medium">Last Scheduled Dump</span>
              <span className="font-bold text-slate-900">{backupStatus.lastBackupTimestamp}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50">
              <span className="text-slate-500 font-medium">Snapshot Size & Checksum</span>
              <div className="text-right">
                <span className="font-bold text-slate-900">{backupStatus.sizeMb} MB</span>
                <span className="block text-[10px] font-mono text-slate-400">
                  SHA-256: {backupStatus.checksumSha256}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50">
              <span className="text-slate-500 font-medium">Storage Target & Retention</span>
              <div className="text-right">
                <span className="font-bold text-slate-800">{backupStatus.targetStorage}</span>
                <span className="block text-[10px] text-emerald-600 font-semibold">
                  Retention: {backupStatus.retentionDays} Days (RPO: {backupStatus.rpoHours}h)
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-100">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span className="font-semibold text-emerald-900">Disaster Drill Test</span>
              </div>
              <span className="text-[11px] font-bold text-emerald-700">
                {backupStatus.lastRestoreDrill}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-slate-400" />
            PostgreSQL 16 High-Availability Cluster
          </span>
          <span className="text-emerald-600 font-bold">100% ONLINE</span>
        </div>
      </Card>
    </div>
  );
};
