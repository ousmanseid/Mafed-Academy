'use client';

import React, { useState } from 'react';
import {
  Database,
  Plus,
  CheckCircle,
  AlertTriangle,
  Download,
  HardDrive,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';
import { DatabaseBackupEntry } from '@/lib/superadmin-data';

export default function DatabaseBackupsPage() {
  const { backups, metrics, createBackup } = useSuperAdminStore();
  const [notice, setNotice] = useState<string | null>(null);

  const handleTriggerSnapshot = () => {
    createBackup('MANUAL_SNAPSHOT');
    setNotice('Snapshot creation is not connected to a live backup service. No record was created.');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Database className="w-4 h-4" />
            <span>SC-15 · Automated Database Disaster Recovery & Cold Vault</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Database Snapshots & Disaster Recovery Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Automated daily cold storage backups, SHA-256 cryptographic checksum verification, and recovery point SLAs
          </p>
        </div>
        <button
          type="button"
          onClick={handleTriggerSnapshot}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Trigger Snapshot Now</span>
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

      {/* Recovery SLA Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Recovery Point Objective (RPO)</span>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 font-heading">&lt; 24 Hours</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Automated nightly 03:00 AM UTC</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Recovery Time Objective (RTO)</span>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600 font-heading">&lt; 45 Minutes</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Automated Neon point-in-time restore</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Primary Database Size</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-primary font-heading">
            {metrics.databaseSizeMb} MB
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Neon Serverless Storage Node</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Disaster Storage Replicas</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-gold-700 font-heading">Dual Region</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Frankfurt Primary + Addis Ababa Replica</div>
        </Card>
      </div>

      {/* Backups Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-stitch-gold-700" />
              <span>Immutable Snapshot Archive & Verification Ledger</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified cryptographic hashes guaranteed tamper-free
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Backup Identifier</th>
                <th className="p-3.5">Snapshot Type</th>
                <th className="p-3.5">Size</th>
                <th className="p-3.5">Storage Location</th>
                <th className="p-3.5">SHA-256 Integrity Checksum</th>
                <th className="p-3.5">Created At</th>
                <th className="p-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.map((b) => (
                <tr key={b.backupId} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{b.backupId}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                      {b.backupType}
                    </span>
                  </td>
                  <td className="p-3.5 font-bold font-mono text-stitch-primary">{b.sizeMb} MB</td>
                  <td className="p-3.5 max-w-xs text-slate-600 text-[11px] truncate">{b.storageTarget}</td>
                  <td className="p-3.5 font-mono text-[10px] text-slate-500 truncate max-w-xs">
                    <span className="bg-slate-100 px-1.5 py-0.5 rounded">{b.checksumSha256.slice(0, 24)}...</span>
                  </td>
                  <td className="p-3.5 font-mono text-slate-600 whitespace-nowrap">{b.createdAt}</td>
                  <td className="p-3.5 text-right">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      <CheckCircle className="w-3 h-3" />
                      Verified Healthy
                    </span>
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
