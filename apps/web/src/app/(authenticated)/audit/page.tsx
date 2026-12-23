'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getActorDisplayName } from '@mafed/shared';
import { FileSearch, Search, Loader2, Lock, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getCachedSnapshot, showThenRefresh } from '@/lib/client-cache';

export default function SystemAuditTrailPage() {
  const [logs, setLogs] = useState<any[]>(() => {
    const cached = getCachedSnapshot<{ logs?: any[] }>('/api/v1/audit?limit=200');
    return Array.isArray(cached?.logs) ? cached.logs : [];
  });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(
    () => !getCachedSnapshot<{ logs?: any[] }>('/api/v1/audit?limit=200')?.logs,
  );

  const requestSeq = useRef(0);
  const loadAudit = async (q = search, force = false) => {
    const qs = new URLSearchParams({ limit: '200' });
    if (q.trim()) qs.set('search', q.trim());
    const url = `/api/v1/audit?${qs.toString()}`;
    const mine = ++requestSeq.current;
    setLoading(force || !getCachedSnapshot(url));
    try {
      await showThenRefresh<{ logs?: any[] }>(
        url,
        (data) => {
          if (mine === requestSeq.current) setLogs(data?.logs || []); // a later search has priority
        },
        { ttlMs: 15_000, force },
      );
    } finally {
      if (mine === requestSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadAudit('');
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stitch-border pb-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stitch-primary bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 mb-2">
            <Lock className="w-3.5 h-3.5" /> IC-14 Append-Only PostgreSQL Audit Log
          </span>
          <h1 className="text-2xl font-bold text-slate-900 font-heading">System Audit Trail</h1>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadAudit(search);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action, entity, role..."
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs"
            />
          </div>
          <Button type="submit" size="sm" variant="outline" className="text-xs flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Filter</span>
          </Button>
        </form>
      </div>

      <Card className="p-6 bg-white border-stitch-border">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-stitch-primary" />
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            <FileSearch className="w-8 h-8 mx-auto text-slate-300 mb-2" />
            No audit log records found in PostgreSQL matching your filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((entry) => (
              <div key={entry.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{entry.action}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px]">
                      {entry.targetEntity}
                      {entry.targetLabel ? ` · ${entry.targetLabel}` : entry.targetId ? `:${entry.targetId.slice(0, 10)}` : ''}
                    </span>
                    {entry.actorRole && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                        {getActorDisplayName(entry.actorRole, entry.actorRole)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {entry.actorUsername ? `@${entry.actorUsername} (${entry.actorName || 'User'})` : 'System'}
                    {entry.ipAddress ? ` · IP ${entry.ipAddress}` : ''}
                    {entry.summary || entry.reason ? ` · ${entry.summary || entry.reason}` : ''}
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  {new Date(entry.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
