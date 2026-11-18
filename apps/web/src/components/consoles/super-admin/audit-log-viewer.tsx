'use client';

import React, { useState } from 'react';
import { Card } from '../../ui/card';
import { Badge } from '../../ui/badge';
import { cn } from '../../../lib/utils';
import {
  FileText,
  Search,
  Download,
  Filter,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  AlertTriangle,
  Lock,
} from 'lucide-react';

export interface AuditEventEntry {
  id: string;
  timestamp: string;
  actorCode: string;
  actorName: string;
  actionCode: string;
  entityType: string;
  entityId: string;
  status: 'SUCCESS' | 'FAILURE';
  ipAddress: string;
  hashPreview: string;
}

export interface AuditLogViewerProps {
  events?: AuditEventEntry[];
  uiState?: 'success' | 'loading' | 'empty' | 'error' | 'unauthorized' | 'partial';
  onExportCsv?: (reason: string) => void;
  className?: string;
}

const DEFAULT_AUDIT_EVENTS: AuditEventEntry[] = [
  {
    id: 'evt-aud-001',
    timestamp: '2026-11-18 23:54:12',
    actorCode: 'ACT-01',
    actorName: 'Ousman Seid',
    actionCode: 'AUD-AUTH-LOGIN',
    entityType: 'UserSession',
    entityId: 'ses-9921',
    status: 'SUCCESS',
    ipAddress: '197.156.104.22',
    hashPreview: 'e3b0c44298fc1c14...b855',
  },
  {
    id: 'evt-aud-002',
    timestamp: '2026-11-18 23:42:08',
    actorCode: 'ACT-01',
    actorName: 'Ousman Seid',
    actionCode: 'AUD-ROLE-APPOINT',
    entityType: 'UserRole',
    entityId: 'usr-3841',
    status: 'SUCCESS',
    ipAddress: '197.156.104.22',
    hashPreview: '8f434346648f6b96...99a1',
  },
  {
    id: 'evt-aud-003',
    timestamp: '2026-11-18 23:15:30',
    actorCode: 'ACT-08',
    actorName: 'Kidanemariam T.',
    actionCode: 'AUD-AUTH-FAIL',
    entityType: 'UserAccount',
    entityId: 'usr-4412',
    status: 'FAILURE',
    ipAddress: '197.156.104.22',
    hashPreview: 'ca978112ca1bbdc...7201',
  },
  {
    id: 'evt-aud-004',
    timestamp: '2026-11-18 22:50:00',
    actorCode: 'ACT-04',
    actorName: 'Eleni Hailu',
    actionCode: 'AUD-STUDENT-ENROLL',
    entityType: 'StudentEnrollment',
    entityId: 'std-2026-0042',
    status: 'SUCCESS',
    ipAddress: '196.188.12.89',
    hashPreview: '5e884898da28047...ab23',
  },
  {
    id: 'evt-aud-005',
    timestamp: '2026-11-18 22:10:14',
    actorCode: 'ACT-07',
    actorName: 'Tadesse Bekele',
    actionCode: 'AUD-PAYMENT-RECONCILE',
    entityType: 'ReceiptVoucher',
    entityId: 'rct-2026-0012',
    status: 'SUCCESS',
    ipAddress: '196.188.14.02',
    hashPreview: '4b227777d4dd1fc...33ef',
  },
];

export const SuperAdminAuditLogViewer: React.FC<AuditLogViewerProps> = ({
  events = DEFAULT_AUDIT_EVENTS,
  uiState = 'success',
  onExportCsv,
  className,
}) => {
  const [filterText, setFilterText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportReason, setExportReason] = useState('');
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const filteredEvents = events.filter((e) => {
    const matchesSearch =
      e.actionCode.toLowerCase().includes(filterText.toLowerCase()) ||
      e.actorName.toLowerCase().includes(filterText.toLowerCase()) ||
      e.actorCode.toLowerCase().includes(filterText.toLowerCase()) ||
      e.entityId.toLowerCase().includes(filterText.toLowerCase()) ||
      e.ipAddress.includes(filterText);

    if (categoryFilter === 'ALL') return matchesSearch;
    return matchesSearch && e.actionCode.includes(categoryFilter);
  });

  const handleExport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!exportReason.trim()) return;

    if (onExportCsv) {
      onExportCsv(exportReason);
    }

    setExportNotice(
      `Audit export generated & logged under SC-33 compliance (Reason: "${exportReason}"). File downloaded.`
    );
    setShowExportModal(false);
    setExportReason('');
  };

  return (
    <Card className={cn('p-6 bg-white border-stitch-border', className)}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-stitch-gold-700" />
            Immutable Forensic Audit Trail (SC-21, SC-29)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Cryptographically sealed event logs with non-repudiation SHA-256 hash linkage
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowExportModal(true)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-stitch-border bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors shadow-2xs shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Audit (CSV)</span>
        </button>
      </div>

      {exportNotice && (
        <div className="mt-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{exportNotice}</span>
          <button onClick={() => setExportNotice(null)} className="text-emerald-600 font-bold">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="mt-4 flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Filter by action code, actor, entity ID, or IP address..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            <option value="AUTH">Authentication (AUTH)</option>
            <option value="ROLE">Appointments (ROLE)</option>
            <option value="STUDENT">Registrar (STUDENT)</option>
            <option value="PAYMENT">Finance (PAYMENT)</option>
          </select>
        </div>
      </div>

      {/* Event List Table */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
              <th className="py-2.5 px-3">Timestamp</th>
              <th className="py-2.5 px-3">Actor</th>
              <th className="py-2.5 px-3">Action Code</th>
              <th className="py-2.5 px-3">Target Entity</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Client IP</th>
              <th className="py-2.5 px-3 text-right">Hash Verification</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredEvents.map((evt) => (
              <tr key={evt.id} className="hover:bg-slate-50/50 transition-colors">
                <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                  {evt.timestamp}
                </td>
                <td className="py-3 px-3">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-800">{evt.actorName}</span>
                    <span className="px-1 py-0.5 rounded bg-slate-100 text-[10px] font-mono font-bold text-slate-600">
                      {evt.actorCode}
                    </span>
                  </div>
                </td>
                <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                  {evt.actionCode}
                </td>
                <td className="py-3 px-3 text-slate-600">
                  <span className="font-mono text-[11px]">{evt.entityType}</span>
                  <span className="block text-[10px] text-slate-400 font-mono">{evt.entityId}</span>
                </td>
                <td className="py-3 px-3">
                  {evt.status === 'SUCCESS' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                      <CheckCircle2 className="w-3 h-3" />
                      SUCCESS
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded">
                      <XCircle className="w-3 h-3" />
                      FAILURE
                    </span>
                  )}
                </td>
                <td className="py-3 px-3 font-mono text-[11px] text-slate-500">{evt.ipAddress}</td>
                <td className="py-3 px-3 text-right font-mono text-[10px] text-slate-400">
                  {evt.hashPreview}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Export Confirmation Modal (REP-SEC-01 & SC-33) */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-stitch-border">
            <div className="flex items-center gap-2 mb-2 text-slate-900 font-bold text-sm">
              <Download className="w-4 h-4 text-stitch-gold-700" />
              <span>Mandatory Export Authorization (REP-SEC-01)</span>
            </div>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Exporting forensic audit records is subject to security rule SC-33. An immutable audit log entry will be created attributing this download to your identity.
            </p>

            <form onSubmit={handleExport} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Justification / Audit Reason *
                </label>
                <textarea
                  required
                  rows={3}
                  value={exportReason}
                  onChange={(e) => setExportReason(e.target.value)}
                  placeholder="e.g. Quarterly external compliance inspection by MoE / Education Bureau..."
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!exportReason.trim()}
                  className="px-4 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 disabled:opacity-50"
                >
                  Confirm & Export CSV
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Card>
  );
};
