'use client';

import { confirmDialog } from '@/components/ui/confirm-dialog';
import React, { useState } from 'react';
import { getActorDisplayName } from '@mafed/shared';
import {
  Unlock,
  CheckCircle,
  ShieldAlert,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';
import { toast } from '@/lib/toast';
import { readable } from '@/lib/display-text';
import { IpAddress } from '@/components/consoles/super-admin/ip-address';

export default function AccountLockoutsPage() {
  const { lockouts, recentFailures, sessions, releaseLockout, revokeSession } = useSuperAdminStore();

  const [pending, setPending] = useState<string | null>(null);
  const errorText = (res: any, fallback: string) => res?.error?.message || res?.message || (typeof res?.error === 'string' ? res.error : fallback);

  const handleUnlock = async (userId: string, username: string) => {
    setPending(userId);
    try {
      const res = await releaseLockout(userId);
      if (res?.success) toast.success(`Unlocked ${username} and cleared the failed sign-in counter.`);
      else toast.error(errorText(res, `Could not unlock ${username}.`));
    } finally {
      setPending(null);
    }
  };

  const handleRevokeSession = async (sessionId: string, who: string) => {
    if (!(await confirmDialog({ title: `Sign ${who} out?`, message: 'This ends the session now. They can sign in again.', confirmLabel: 'Sign out', tone: 'danger' }))) return;
    setPending(sessionId);
    try {
      const res = await revokeSession(sessionId);
      if (res?.success) toast.success(`${who} was signed out of that session.`);
      else toast.error(errorText(res, 'The session was not revoked.'));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Sign-ins and Locked Accounts
        </h1>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider" title="Accounts lock after 5 failed sign-ins in a row">Locked accounts</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-red-600 font-heading">
              {lockouts.filter((l) => l.status === 'Locked' || l.failedLoginCount >= 5).length}
            </span>
          </div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Failed sign-ins</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-amber-600 font-heading">
              {recentFailures.length}
            </span>
          </div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active sessions</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-emerald-600 font-heading">
              {sessions.length}
            </span>
          </div>
        </Card>
      </div>

      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            <span>Locked accounts</span>
          </h2>
        </div>

        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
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
                  <td colSpan={7} className="p-8 text-center text-slate-500">
                    No locked accounts.
                  </td>
                </tr>
              ) : (
                lockouts.map((l) => (
                  <tr key={l.userId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3.5 font-mono font-bold text-slate-900">{l.username}</td>
                    <td className="p-3.5 text-slate-700">{l.fullName}</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800">
                        {l.roleCode ? getActorDisplayName(l.roleCode, l.roleCode) : '—'}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono font-bold text-red-600">{l.failedLoginCount} / 5</td>
                    <td className="p-3.5 font-mono text-slate-500 text-[11px]">
                      {l.lockedUntil ? new Date(l.lockedUntil).toLocaleString() : '—'}
                    </td>
                    <td className="p-3.5">{readable(l.status)}</td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      {l.status === 'Locked' || l.failedLoginCount > 0 ? (
                        <button
                          type="button"
                          disabled={pending === l.userId}
                          onClick={() => handleUnlock(l.userId, l.username)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stitch-primary text-white font-bold hover:bg-stitch-primary-600 text-xs shadow-2xs disabled:opacity-50"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>{pending === l.userId ? 'Unlocking…' : 'Unlock Account'}</span>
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
          <h2 className="text-sm font-bold text-slate-900">Active sessions</h2>
        </div>
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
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
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No active sessions.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="p-3.5">
                      <div className="font-bold text-slate-800">{s.fullName || s.username || s.user?.username || s.userId}</div>
                      {(s.username || s.user?.username) && <div className="text-[10px] font-mono text-slate-500">@{s.username || s.user?.username}</div>}
                    </td>
                    <td className="p-3.5">{getActorDisplayName(s.actorCode, 'User')}</td>
                    <td className="p-3.5 font-mono text-slate-500"><IpAddress value={s.ipAddress} /></td>
                    <td className="p-3.5 font-mono text-slate-500">
                      {new Date(s.lastActivityAt).toLocaleString()}
                    </td>
                    <td className="p-3.5 text-right">
                      <button
                        type="button"
                        disabled={pending === s.id}
                        onClick={() => handleRevokeSession(s.id, s.fullName || s.username || s.user?.username || 'This user')}
                        className="px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-[11px] disabled:opacity-50"
                      >
                        {pending === s.id ? 'Revoking…' : 'Revoke Session'}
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
