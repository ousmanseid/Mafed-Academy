'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getActorDisplayName } from '@mafed/shared';
import { Download, FileText, RefreshCw, Search, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { toast } from '@/lib/toast';
import { showThenRefresh } from '@/lib/client-cache';
import { downloadCsv } from '@/lib/export-csv';
import { ipText } from '@/lib/ip-display';
import { IpAddress } from '@/components/consoles/super-admin/ip-address';

interface AuditRow {
  id: string;
  actorUserId: string | null;
  actorUsername: string | null;
  actorName: string | null;
  actorRole: string | null;
  eventCategory: string | null;
  action: string;
  targetEntity: string | null;
  targetId: string | null;
  targetLabel: string | null;
  reason: string | null;
  summary: string | null;
  beforeRedacted: unknown;
  afterRedacted: unknown;
  ipAddress: string | null;
  createdAt: string;
}

const CATEGORIES = ['', 'IAM', 'Security', 'Academic', 'Academics', 'Finance', 'Admissions', 'Registrar', 'HR', 'Communications', 'Governance'];
const PAGE = 100;

function query(params: Record<string, string | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  return q.toString();
}

/**
 * Forensic audit trail: every audited operation with who did it, in which role, on which record, what changed and
 * when. Filters run on the server; older rows load page by page.
 */
export default function ForensicAuditTrailPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [detail, setDetail] = useState<AuditRow | null>(null);
  const seq = useRef(0);

  const load = useCallback(
    async (append: boolean, before?: string) => {
      const mine = ++seq.current;
      setLoading(true);
      try {
        const res = await showThenRefresh<{ logs?: AuditRow[]; hasMore?: boolean }>(
          `/api/v1/superadmin/audit?${query({
            limit: String(PAGE),
            search: search.trim() || undefined,
            eventCategory: category || undefined,
            from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
            to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
            before,
          })}`,
          (body) => {
            if (mine !== seq.current) return;
            const list: AuditRow[] = Array.isArray(body?.logs) ? body.logs : [];
            setRows((prev) => (append ? [...prev, ...list] : list));
            setHasMore(Boolean(body?.hasMore));
          },
          // Older rows are added to the list, so they are taken once, from the server.
          append ? { force: true } : { fresh: true },
        );
        if (!res.ok) throw new Error(res.error);
      } catch (err) {
        if (mine === seq.current) toast.error('Audit trail not loaded', { description: (err as Error).message });
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    },
    [search, category, from, to],
  );

  useEffect(() => {
    const t = setTimeout(() => void load(false), search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const exportCsv = () => {
    if (rows.length === 0) {
      toast.warning('Nothing to export', { description: 'No audit rows match the current filters.' });
      return;
    }
    downloadCsv(
      `mafed-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Time', 'User', 'Username', 'Role', 'Category', 'Action', 'Entity', 'Record', 'Record ID', 'Detail', 'IP address'],
      rows.map((r) => [
        new Date(r.createdAt).toISOString(),
        r.actorName ?? 'System',
        r.actorUsername ?? '',
        r.actorRole ? getActorDisplayName(r.actorRole, r.actorRole) : '',
        r.eventCategory ?? '',
        r.action,
        r.targetEntity ?? '',
        r.targetLabel ?? '',
        r.targetId ?? '',
        r.summary ?? '',
        ipText(r.ipAddress),
      ]),
    );
    toast.success(`Exported ${rows.length} audit rows.`);
  };

  const input = 'px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-stitch-primary';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4" data-print-hide>
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <FileText className="w-4 h-4" />
            <span>Immutable audit log</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Forensic Audit Trail</h1>
          <p className="text-xs text-slate-500 mt-1">Append-only record of who did what, on which record, and when. Rows cannot be edited or deleted.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void load(false)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold hover:bg-slate-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm">
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      <Card className="p-4 bg-white border-stitch-border flex flex-col lg:flex-row lg:items-center gap-3" data-print-hide>
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="User, username, action, entity, record id, reason…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`${input} w-full pl-9`}
          />
        </div>
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className={input}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c || 'All categories'}</option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-[11px] text-slate-600">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} /></label>
        <label className="flex items-center gap-1 text-[11px] text-slate-600">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} /></label>
        <span className="text-[11px] text-slate-500 lg:ml-auto">{rows.length} shown{hasMore ? ' · more available' : ''}</span>
      </Card>

      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3">Time</th>
                <th className="p-3">User</th>
                <th className="p-3">Action</th>
                <th className="p-3">Entity</th>
                <th className="p-3">Detail</th>
                <th className="p-3">IP address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">{loading ? 'Loading…' : 'No audit rows match these filters.'}</td>
                </tr>
              ) : (
                rows.map((log) => (
                  <tr key={log.id} onClick={() => setDetail(log)} className="hover:bg-slate-50/80 cursor-pointer" title="Open the full record">
                    <td className="p-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{log.actorName ?? 'System'}</div>
                      <div className="text-[10px] text-stitch-gold-700">
                        {log.actorRole ? getActorDisplayName(log.actorRole, log.actorRole) : 'Automated'}
                        {log.actorUsername ? ` · @${log.actorUsername}` : ''}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="font-mono font-bold text-slate-800">{log.action}</div>
                      {log.eventCategory && <div className="text-[10px] text-slate-500">{log.eventCategory}</div>}
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-800">{log.targetEntity ?? '—'}</div>
                      <div className="text-[10px] text-slate-500">{log.targetLabel ?? ''}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{log.targetId ?? ''}</div>
                    </td>
                    <td className="p-3 text-slate-700 max-w-xs truncate">{log.summary ?? '—'}</td>
                    <td className="p-3 font-mono text-[11px] text-slate-600"><IpAddress value={log.ipAddress} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {hasMore && (
          <div className="p-3 border-t border-slate-100 text-center" data-print-hide>
            <button
              type="button"
              disabled={loading}
              onClick={() => void load(true, rows[rows.length - 1]?.createdAt)}
              className="text-xs font-bold text-stitch-primary hover:underline disabled:opacity-50"
            >
              {loading ? 'Loading…' : 'Load older entries'}
            </button>
          </div>
        )}
      </Card>

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" onClick={() => setDetail(null)}>
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 font-mono">{detail.action}</h2>
                <p className="text-slate-500">{new Date(detail.createdAt).toLocaleString()} · {detail.eventCategory ?? 'Uncategorised'}</p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="p-1 rounded-lg hover:bg-slate-100" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1">
              <dt className="text-slate-500">User</dt>
              <dd className="font-semibold">{detail.actorName ?? 'System'}{detail.actorUsername ? ` (@${detail.actorUsername})` : ''}</dd>
              <dt className="text-slate-500">Role</dt>
              <dd>{detail.actorRole ? getActorDisplayName(detail.actorRole, detail.actorRole) : 'Automated'}</dd>
              <dt className="text-slate-500">Entity</dt>
              <dd>{detail.targetEntity ?? '—'} {detail.targetLabel ? `· ${detail.targetLabel}` : ''}</dd>
              <dt className="text-slate-500">Record ID</dt>
              <dd className="font-mono break-all">{detail.targetId ?? '—'}</dd>
              <dt className="text-slate-500">Reason</dt>
              <dd>{detail.reason ?? '—'}</dd>
              <dt className="text-slate-500">IP address</dt>
              <dd><IpAddress value={detail.ipAddress} /></dd>
              <dt className="text-slate-500">Audit row</dt>
              <dd className="font-mono break-all">{detail.id}</dd>
            </dl>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(['beforeRedacted', 'afterRedacted'] as const).map((k) => (
                <div key={k}>
                  <p className="font-bold text-slate-700 mb-1">{k === 'beforeRedacted' ? 'Before' : 'After'}</p>
                  <pre className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-[10px] whitespace-pre-wrap break-all">
                    {detail[k] ? JSON.stringify(detail[k], null, 2) : '—'}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
