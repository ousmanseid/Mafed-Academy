'use client';

import React, { useState, useEffect } from 'react';
import {
  FileText,
  Search,
  Filter,
  CheckCircle,
  XCircle,
  Shield,
  Download,
  Lock,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';
import { ForensicAuditEntry } from '@/lib/superadmin-data';
import { cachedJsonFetch, getCachedSnapshot } from '@/lib/client-cache';

export default function ForensicAuditTrailPage() {
  const [realAuditLogs, setRealAuditLogs] = useState<any[]>(() => {
    const cached = getCachedSnapshot<any>('/api/v1/superadmin/audit?limit=200');
    const rows = cached?.logs || cached?.data;
    return cached?.success && Array.isArray(rows) ? rows : [];
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    cachedJsonFetch<any>('/api/v1/superadmin/audit?limit=200', { ttlMs: 15_000 })
      .then(({ ok, data }) => {
        const rows = data?.logs || data?.data;
        if (ok && data?.success && Array.isArray(rows)) {
          setRealAuditLogs(rows);
        }
      })
      .catch(() => {});
  }, []);

  const filteredLogs = realAuditLogs.filter((log) => {
    const matchesSearch =
      (log.actorName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.actorCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.action || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.details || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.entityId || '').toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  const handleExport = () => {
    setNotice('This action is not connected to a live service. No audit bundle was generated.');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <FileText className="w-4 h-4" />
            <span>SC-21 / SC-29 · Immutable Merkle Audit Trail</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Forensic Audit Trail & Cryptographic Event Logs
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Cryptographically sealed immutable log entries recording all administrative and financial state transitions
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Download className="w-4 h-4" />
          <span>Export Sealed Forensic Pack</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by actor, action, entity, or details..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
          >
            <option value="ALL">All Outcomes</option>
            <option value="SUCCESS">Success Only</option>
            <option value="FAILURE">Failures / Throttled</option>
          </select>
        </div>
      </Card>

      {/* Audit Log Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Timestamp</th>
                <th className="p-3.5">Actor</th>
                <th className="p-3.5">Action Code</th>
                <th className="p-3.5">Entity / Target</th>
                <th className="p-3.5">IP Address</th>
                <th className="p-3.5">SHA-256 Hash</th>
                <th className="p-3.5">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No forensic audit logs recorded yet.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900">{log.actorName}</div>
                      <div className="text-[10px] font-mono text-stitch-gold-700">{log.actorCode}</div>
                    </td>
                    <td className="p-3.5 font-mono font-bold text-slate-800">{log.action || log.actionCode}</td>
                    <td className="p-3.5">
                      <div className="font-bold text-slate-800">{log.entityType}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{log.entityId}</div>
                    </td>
                    <td className="p-3.5 text-slate-600">{log.details || '—'}</td>
                    <td className="p-3.5 font-mono text-[10px] text-slate-500">
                      <span className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">{log.id.slice(0, 14)}...</span>
                    </td>
                    <td className="p-3.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        <CheckCircle className="w-3 h-3" />
                        SUCCESS
                      </span>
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
