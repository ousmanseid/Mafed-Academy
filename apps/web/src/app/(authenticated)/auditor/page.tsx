'use client';

import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Search,
  CheckCircle,
  Lock,
  Activity,
  AlertTriangle,
  Receipt,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cachedJsonFetch, getCachedSnapshot } from '@/lib/client-cache';

interface AuditorOverviewData {
  compliance: {
    immutableAuditTriggerActive: boolean;
    auditLogsCount: number;
    verifiedPaymentsCount: number;
    receiptedPaymentsCount: number;
    unreceiptedVerifiedPayments: number;
    totalGuardianLinks: number;
    verifiedGuardianLinks: number;
    publishedResultsCount: number;
    correctionRequestsCount: number;
    lockedAccountsCount: number;
    suspendedAccountsCount: number;
    failedLogins24h: number;
  };
  recentReceipts: Array<{
    id: string;
    receiptNumber: string;
    issuedToName: string;
    amountEtb: number;
    provider: string;
    providerReference: string | null;
    paymentStatus: string;
    issuedAt: string;
  }>;
  recentAuditLogs: Array<{
    id: string;
    action: string;
    targetEntity: string;
    targetId: string | null;
    actorRole: string | null;
    actorUsername: string | null;
    eventCategory: string;
    reason: string | null;
    createdAt: string;
  }>;
}

export default function AuditorDashboard() {
  const [data, setData] = useState<AuditorOverviewData | null>(
    () => getCachedSnapshot<AuditorOverviewData>('/api/v1/auditor/overview') ?? null,
  );
  const [loading, setLoading] = useState(
    () => !getCachedSnapshot<AuditorOverviewData>('/api/v1/auditor/overview'),
  );
  const [error, setError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');

  useEffect(() => {
    cachedJsonFetch<AuditorOverviewData>('/api/v1/auditor/overview', { ttlMs: 15_000 })
      .then(({ ok, data: json }) => {
        if (!ok || !json) throw new Error('Unable to load live auditor telemetry from backend.');
        setData(json);
      })
      .catch((err: any) => setError(err?.message || 'Audit telemetry load error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-stitch-primary" />
        <span>Querying PostgreSQL immutable audit log and financial controls...</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6">
        <Card className="p-6 border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error || 'Audit overview unavailable.'}</span>
        </Card>
      </div>
    );
  }

  const c = data.compliance;
  const filteredLogs = data.recentAuditLogs.filter((entry) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.action.toLowerCase().includes(q) ||
      entry.targetEntity.toLowerCase().includes(q) ||
      (entry.actorRole || '').toLowerCase().includes(q) ||
      (entry.actorUsername || '').toLowerCase().includes(q) ||
      (entry.reason || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stitch-border pb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stitch-primary bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 mb-2">
            <ShieldCheck className="w-3.5 h-3.5" /> ACT-16 · Read-Only Institutional Auditor
          </span>
          <h1 className="text-2xl font-bold text-slate-900 font-heading">
            Compliance &amp; Append-Only Audit Inspection
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live verification against PostgreSQL audit_log, receipts, guardian links, and published grades.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border ${
            c.immutableAuditTriggerActive
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          {c.immutableAuditTriggerActive ? 'IC-14 Trigger Active (Append-Only)' : 'IC-14 Trigger Missing'}
        </span>
      </div>

      {/* Live Metric Cards (0 fake numbers) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Audit Log Entries</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{c.auditLogsCount}</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Live DB</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Immutable Postgres records
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Payment Receipt Coverage</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {c.receiptedPaymentsCount} / {c.verifiedPaymentsCount}
            </span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded ${
                c.unreceiptedVerifiedPayments === 0 ? 'text-emerald-600 bg-emerald-50' : 'text-amber-700 bg-amber-50'
              }`}
            >
              {c.unreceiptedVerifiedPayments} Gaps
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Verified payments with ETB receipt (IC-13)
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Guardian Links Verified</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {c.verifiedGuardianLinks} / {c.totalGuardianLinks}
            </span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">IC-04</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Results published: {c.publishedResultsCount} · Corrections: {c.correctionRequestsCount}
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Auth Security Posture</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {c.failedLogins24h}
            </span>
            <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">24h Failures</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Locked: {c.lockedAccountsCount} · Suspended: {c.suspendedAccountsCount}
          </div>
        </Card>
      </div>

      {/* Live Audit Log Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-stitch-primary" />
              Immutable System Audit Stream
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time redacted trace of identity, admission, finance, and academic transitions
            </p>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Filter action, entity, actor..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            />
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No audit events recorded matching your filter yet.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {filteredLogs.map((entry) => (
              <div key={entry.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{entry.action}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-700">
                      {entry.targetEntity}{entry.targetId ? `:${entry.targetId.slice(0, 8)}` : ''}
                    </span>
                    {entry.actorRole && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        {entry.actorRole}
                      </span>
                    )}
                  </div>
                  {(entry.actorUsername || entry.reason) && (
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {entry.actorUsername ? `Actor: @${entry.actorUsername}` : ''}
                      {entry.actorUsername && entry.reason ? ' · ' : ''}
                      {entry.reason || ''}
                    </div>
                  )}
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {new Date(entry.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Live Financial Receipts Audit */}
      <Card className="p-6 bg-white border-stitch-border">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
          <Receipt className="w-4 h-4 text-stitch-gold-700" />
          Issued Financial Receipts ({data.recentReceipts.length})
        </h3>
        {data.recentReceipts.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No financial receipts have been issued in the database yet.
          </div>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {data.recentReceipts.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-mono font-bold text-slate-900">{r.receiptNumber}</span>
                  <span className="text-slate-500 ml-2">{r.issuedToName}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-emerald-700">{r.amountEtb.toFixed(2)} ETB</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
                    <CheckCircle className="w-3 h-3" /> {r.provider}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
