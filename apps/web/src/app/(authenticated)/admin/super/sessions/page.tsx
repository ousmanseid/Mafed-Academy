'use client';

import React, { useState } from 'react';
import {
  UserX,
  Lock,
  Unlock,
  CheckCircle,
  AlertTriangle,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';
import { AccountLockoutItem } from '@/lib/superadmin-data';

export default function AccountLockoutsPage() {
  const { lockouts, releaseLockout, metrics } = useSuperAdminStore();
  const [notice, setNotice] = useState<string | null>(null);

  const handleUnlock = (lockoutId: string, username: string) => {
    releaseLockout(lockoutId);
    setNotice(`Account ${username}: this action is not connected to a live service. No lockout was changed.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <UserX className="w-4 h-4" />
          <span>SC-02 · Brute Force Protection & Session Governance</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Account Lockouts & Identity Throttling Queue
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Automated lockouts triggered after 5 consecutive failed Argon2id authentication attempts
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Lockout Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Lockouts</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-red-600 font-heading">
              {metrics.activeLockoutsCount} Accounts
            </span>
            <span className="text-[10px] bg-red-50 text-red-700 font-bold px-2 py-0.5 rounded">
              Throttled
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Suspicious credential stuffing protection</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Failed Logins (24h)</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-amber-600 font-heading">
              {metrics.failedLogins24h} Attempts
            </span>
            <span className="text-[10px] bg-amber-50 text-amber-700 font-bold px-2 py-0.5 rounded">
              Low Threat
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Normal distribution pattern</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active User Sessions</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-emerald-600 font-heading">
              {metrics.activeSessionsCount}
            </span>
            <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded">
              HttpOnly Secure
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Encrypted JWT cookie tokens</div>
        </Card>
      </div>

      {/* Lockouts Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            <span>Active Account Lockouts & Throttled Identities (SC-02)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Manual administrative release unlocks the account immediately without waiting for the 15-minute cooldown
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Lockout ID</th>
                <th className="p-3.5">Target Username</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5">Source IP</th>
                <th className="p-3.5">Failed Attempts</th>
                <th className="p-3.5">Timestamp</th>
                <th className="p-3.5">Reason</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lockouts.map((l) => (
                <tr key={l.lockoutId} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{l.lockoutId}</td>
                  <td className="p-3.5 font-bold text-slate-900">{l.username}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800">
                      {l.actorCode}
                    </span>
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-slate-600">{l.ipAddress}</td>
                  <td className="p-3.5 font-mono font-bold text-red-600 text-center">{l.failedAttempts} / 5</td>
                  <td className="p-3.5 font-mono text-slate-500 text-[11px]">{l.lockedAt}</td>
                  <td className="p-3.5 max-w-xs text-slate-600 text-[11px] truncate">{l.reason}</td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    {l.status === 'LOCKED' ? (
                      <button
                        type="button"
                        onClick={() => handleUnlock(l.lockoutId, l.username)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stitch-primary text-white font-bold hover:bg-stitch-primary-600 text-xs shadow-2xs"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Unlock Account</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Released
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
