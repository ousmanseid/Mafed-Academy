'use client';

import React, { useState } from 'react';
import {
  ShieldAlert,
  Search,
  CheckCircle,
  FileCheck,
  AlertTriangle,
  Lock,
  Download,
  Eye,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface ComplianceCheck {
  id: string;
  code: string;
  title: string;
  category: 'INTEGRITY_CONSTRAINT' | 'SECURITY_CONTROL' | 'FINANCIAL_ACCURACY';
  status: 'COMPLIANT' | 'FLAGGED' | 'VERIFIED';
  lastInspected: string;
  details: string;
}

const COMPLIANCE_CHECKS: ComplianceCheck[] = [
  {
    id: 'chk-01',
    code: 'IC-05 / IC-06',
    title: 'Grade Assessment Lockout & Alteration Non-Repudiation',
    category: 'INTEGRITY_CONSTRAINT',
    status: 'COMPLIANT',
    lastInspected: '2026-11-18 22:00',
    details: 'Zero unauthorized mark alterations detected post-teacher lock. Director approvals verified for 1 appeal.',
  },
  {
    id: 'chk-02',
    code: 'IC-13',
    title: 'ETB Receipt Sequence & Dual-Signature Integrity',
    category: 'FINANCIAL_ACCURACY',
    status: 'COMPLIANT',
    lastInspected: '2026-11-18 23:15',
    details: 'Sequence RCT-2026-000001 through RCT-2026-000414 verified with zero gaps and matching gateway checksums.',
  },
  {
    id: 'chk-03',
    code: 'IC-04',
    title: 'Parent-Student Relationship Multi-Child Access Boundary',
    category: 'INTEGRITY_CONSTRAINT',
    status: 'COMPLIANT',
    lastInspected: '2026-11-18 21:30',
    details: 'All active parent linkages verified against biological/legal guardian documentation.',
  },
  {
    id: 'chk-04',
    code: 'SC-21 / SC-29',
    title: 'Cryptographic Audit Trail Immutability & Hash Chaining',
    category: 'SECURITY_CONTROL',
    status: 'COMPLIANT',
    lastInspected: '2026-11-18 23:45',
    details: 'Audit log SHA-256 hash chains verified intact with zero deletions or backdated modifications.',
  },
];

export default function AuditorInspectorConsolePage() {
  const [filterText, setFilterText] = useState('');
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const handleExportComplianceReport = () => {
    setDownloadNotice(
      'Forensic Compliance Dossier exported. Query cryptographically sealed and logged under SC-29 compliance.'
    );
  };

  const filteredChecks = COMPLIANCE_CHECKS.filter(
    (c) =>
      c.title.toLowerCase().includes(filterText.toLowerCase()) ||
      c.code.toLowerCase().includes(filterText.toLowerCase()) ||
      c.category.toLowerCase().includes(filterText.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <ShieldAlert className="w-4 h-4" />
            <span>Forensic Audit & Regulatory Inspection · ACT-16</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Auditor & Inspector Console
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Independent verification of integrity constraints, financial ledger sequences, and cryptographic audit trails
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportComplianceReport}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-stitch-gold" />
          <span>Export Compliance Audit</span>
        </button>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_16}
        customNotice="External Auditor Mode: Read-only forensic inspection. Every query executed is cryptographically logged with IP and timestamp to the immutable audit trail (SC-29)."
      />

      {downloadNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{downloadNotice}</span>
          <button onClick={() => setDownloadNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Auditor KPI Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Integrity Constraints</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">14 / 14</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">100% PASS</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            IC-01 through IC-14 Triggers
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Security Controls</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">35 / 35</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Active</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            SC-01 through SC-35 Enforced
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Receipt Sequence Audit</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">0 Gaps</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Verified</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            414 Receipts Reconciled
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Audit Chain Status</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">SEALED</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">SHA-256</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Non-repudiation verified
          </div>
        </Card>
      </div>

      {/* Compliance Verification Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-stitch-gold-700" />
              Statutory Compliance & Constraint Verification
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Automated institutional audits against Ministry of Education guidelines and internal controls
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search compliance check or code..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {filteredChecks.map((chk) => (
            <div key={chk.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{chk.title}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-bold text-slate-700">
                    {chk.code}
                  </span>
                </div>
                <p className="text-slate-600 text-xs leading-relaxed">{chk.details}</p>
                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                  <span>Category: <strong className="text-slate-600">{chk.category}</strong></span>
                  <span>•</span>
                  <span>Last Verified: <strong className="text-slate-600 font-mono">{chk.lastInspected}</strong></span>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0 self-start sm:self-center">
                <CheckCircle className="w-3.5 h-3.5" />
                {chk.status}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
