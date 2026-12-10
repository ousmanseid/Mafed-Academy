'use client';

import React, { useState } from 'react';
import { getActorDisplayName } from '@mafed/shared';
import {
  UserX,
  Unlock,
  CheckCircle,
  ShieldAlert,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';

export default function AccountLockoutsPage() {
  const { lockouts, recentFailures, sessions, releaseLockout, revokeSession } = useSuperAdminStore();
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleUnlock = async (userId: string, username: string) => {
    setNotice(null);
    const res = await releaseLockout(userId);
    if (res?.success) {
      setNotice({ type: 'success', text: `Unlocked account ${username} and cleared failed login counter.` });
    } else {
      setNotice({ type: 'error', text: res?.message || res?.error || `Failed to unlock ${username}.` });
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setNotice(null);
    const res = await revokeSession(sessionId);
    if (res?.success) {
      setNotice({ type: 'success', text: `Session ${sessionId.slice(0, 8)} revoked immediately.` });
    } else {
      setNotice({ type: 'error', text: res?.message || res?.error || 'Failed to revoke session.' });
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <UserX className="w-4 h-4" />
          <span>SC-02 · Brute Force Protection &amp; Session Governance</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Account Lockouts &amp; Active Session Controls
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Automated lockouts triggered after 5 consecutive failed Argon2id attempts and live PostgreSQL session registry
        </p>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Lockouts / Throttled</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-red-600 font-heading">
              {lockouts.filter((l) => l.status === 'Locked' || l.failedLoginCount >= 5).length} Accounts
            </span>
            <span className="text-[10px] bg-red-50 text-red-700 font-bold px-2 py-0.5 rounded">DB Checked</span>
          </div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Logged Auth Failures</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-amber-600 font-heading">
              {recentFailures.length} Attempts
            </span>
            <span className="text-[10px] bg-amber-50 text-amber-700 font-bold px-2 py-0.5 rounded">LoginHistory</span>
          </div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active User Sessions</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-emerald-600 font-heading">
              {sessions.length}
            </span>
            <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded">HttpOnly DB</span>
          </div>
        </Card>
      </div>

      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            <span>Locked or Throttled Accounts (SC-02)</span>
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Username</th>
                <th className="p-3.5">Full Name</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5">Failed Attempts</th>
                <th className="p-3.5">Locked Until</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lockouts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Zero locked or throttled accounts in the database.
                  </td>
                </tr>
              ) : (
                lockouts.map((l) => (
                  <tr key={l.userId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3.5 font-mono font-bold text-slate-900">{l.username}</td>
                    <td className="p-3.5 text-slate-700">{l.fullName}</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800">
                        {l.roleCode || '—'}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono font-bold text-red-600">{l.failedLoginCount} / 5</td>
                    <td className="p-3.5 font-mono text-slate-500 text-[11px]">
                      {l.lockedUntil ? new Date(l.lockedUntil).toLocaleString() : '—'}
                    </td>
                    <td className="p-3.5">{l.status}</td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      {l.status === 'Locked' || l.failedLoginCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleUnlock(l.userId, l.username)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stitch-primary text-white font-bold hover:bg-stitch-primary-600 text-xs shadow-2xs"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unlock Account</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                          <CheckCircle className="w-3.5 h-3.5" />
                          Clear
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">Active Database Sessions</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Username</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5">IP Address</th>
                <th className="p-3.5">Last Activity</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sessions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    No active sessions returned.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="p-3.5 font-mono font-bold text-slate-800">{s.user?.username || s.userId}</td>
                    <td className="p-3.5">{getActorDisplayName(s.actorCode, s.actorCode)}</td>
                    <td className="p-3.5 font-mono text-slate-500">{s.ipAddress || '—'}</td>
                    <td className="p-3.5 font-mono text-slate-500">
                      {new Date(s.lastActivityAt).toLocaleString()}
                    </td>
                    <td className="p-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.id)}
                        className="px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-[11px]"
                      >
                        Revoke Session
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
