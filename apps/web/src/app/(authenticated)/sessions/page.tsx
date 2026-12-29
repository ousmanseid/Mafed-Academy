'use client';

import React, { useEffect, useState } from 'react';
import { readable } from '@/lib/display-text';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { Activity, ShieldAlert, Unlock, PowerOff, Loader2, RefreshCw } from 'lucide-react';
import { announceDataLoad, onDataRetry } from '@/lib/section-loader';
import { toast } from '@/lib/toast';
import { ipText } from '@/lib/ip-display';
import { getActorDisplayName } from '@mafed/shared';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getCachedSnapshot, invalidateClientCache, showThenRefresh, expireClientCache } from '@/lib/client-cache';

export default function SessionsAndLockoutsPage() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [lockedAccounts, setLockedAccounts] = useState<any[]>([]);
  const [recentFailures, setRecentFailures] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadData = async (force = false, quiet = false) => {
    if (!quiet) setLoading(!getCachedSnapshot('/api/v1/superadmin/sessions'));
    try {
      if (force) expireClientCache('/api/v1/superadmin/');
      const results = await Promise.all([
        showThenRefresh<any>('/api/v1/superadmin/sessions', (data) => setSessions(data?.sessions || []), {
          ttlMs: 15_000,
          force,
        }),
        showThenRefresh<any>(
          '/api/v1/superadmin/lockouts',
          (data) => {
            setLockedAccounts(data?.lockedAccounts || []);
            setRecentFailures(data?.recentFailures || []);
          },
          { ttlMs: 15_000, force },
        ),
      ]);
      announceDataLoad({
        source: 'sessions',
        failedSections: ['Signed-in users', 'Locked accounts'].filter((_, i) => !results[i]?.ok),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    return onDataRetry('sessions', () => void loadData(true));
  }, []);
  useRealtimeSync(['admin'], () => void loadData(true, true));

  const handleRevokeSession = async (id: string) => {
    if (busyKey) return;
    setBusyKey(`revoke:${id}`);
    try {
      const res = await fetch(`/api/v1/superadmin/sessions/${encodeURIComponent(id)}/revoke`, {
        method: 'POST',
      });
      if (res.ok) {
        invalidateClientCache('/api/v1/superadmin/');
        toast.success('Session ended.');
        await loadData(true, true);
      } else {
        toast.error('Failed to revoke session.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnlockAccount = async (userId: string) => {
    if (busyKey) return;
    setBusyKey(`unlock:${userId}`);
    try {
      const res = await fetch(`/api/v1/superadmin/lockouts/${encodeURIComponent(userId)}/unlock`, {
        method: 'POST',
      });
      if (res.ok) {
        invalidateClientCache('/api/v1/superadmin/');
        toast.success('Account unlocked.');
        await loadData(true, true);
      } else {
        toast.error('Failed to unlock account.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-stitch-border pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 font-heading">Active Sessions &amp; Lockouts</h1>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadData(true)} className="text-xs flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </Button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-stitch-primary" />
        </div>
      ) : (
        <div className="space-y-6">
          <Card className="p-6 bg-white border-stitch-border">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
              <Activity className="w-4 h-4 text-stitch-primary" />
              Active Sessions ({sessions.length})
            </h2>
            {sessions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No active sessions.</p>
            ) : (
              <div className="divide-y divide-slate-100 mt-2">
                {sessions.map((s) => (
                  <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {s.fullName} <span className="font-mono text-slate-500">(@{s.username})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Role: <span>{getActorDisplayName(s.actorCode, s.actorCode)}</span> · IP: {ipText(s.ipAddress)} · Last activity:{' '}
                        {new Date(s.lastActivityAt).toLocaleString()}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyKey !== null}
                      onClick={() => handleRevokeSession(s.id)}
                      className="text-rose-700 border-rose-200 hover:bg-rose-50 text-xs flex items-center gap-1 disabled:opacity-50"
                    >
                      <PowerOff className="w-3.5 h-3.5" />
                      <span>{busyKey === `revoke:${s.id}` ? 'Revoking...' : 'Revoke'}</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6 bg-white border-stitch-border">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              Locked accounts ({lockedAccounts.length})
            </h2>
            {lockedAccounts.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No locked accounts.</p>
            ) : (
              <div className="divide-y divide-slate-100 mt-2">
                {lockedAccounts.map((acc) => (
                  <div key={acc.userId} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {acc.fullName} (@{acc.username})
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Status: <strong>{readable(acc.status)}</strong> · Failed Attempts: {acc.failedLoginCount}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      disabled={busyKey !== null}
                      onClick={() => handleUnlockAccount(acc.userId)}
                      className="bg-stitch-primary text-white text-xs flex items-center gap-1 disabled:opacity-50"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>{busyKey === `unlock:${acc.userId}` ? 'Unlocking...' : 'Unlock Account'}</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6 bg-white border-stitch-border">
            <h2 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-100">
              Recent failed sign-ins ({recentFailures.length})
            </h2>
            {recentFailures.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No failed sign-ins.</p>
            ) : (
              <div className="divide-y divide-slate-100 mt-2 text-xs">
                {recentFailures.slice(0, 20).map((f) => (
                  <div key={f.id} className="py-2 flex items-center justify-between">
                    <span>
                      <strong className="font-mono">{readable(f.outcome)}</strong> — {f.user?.username || 'unknown user'} (IP: {ipText(f.ipAddress)})
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {new Date(f.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
