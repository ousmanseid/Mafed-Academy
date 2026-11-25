'use client';

import React, { useState } from 'react';
import {
  Database,
  Plus,
  CheckCircle,
  HardDrive,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';

export default function DatabaseBackupsPage() {
  const { backups, telemetry, triggerManualBackup } = useSuperAdminStore();
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const totalBytes = backups.reduce((sum, b) => sum + Number(b.byteSize || 0), 0);
  const latestSizeKb = telemetry?.latestBackup ? (telemetry.latestBackup.byteSize / 1024).toFixed(1) : '0.0';

  const handleTriggerSnapshot = async () => {
    setIsRunning(true);
    setNotice(null);
    try {
      const res = await triggerManualBackup();
      if (res?.success) {
        setNotice({ type: 'success', text: `Encrypted AES-256-GCM snapshot recorded (${res.backup?.id}).` });
      } else {
        setNotice({ type: 'error', text: res?.message || res?.error || 'Failed to generate snapshot.' });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Backup request failed.' });
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Database className="w-4 h-4" />
            <span>SC-15 · Encrypted Database Snapshots &amp; Disaster Recovery</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Database Snapshots &amp; Disaster Recovery Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            AES-256-GCM encrypted metadata archives, SHA-256 cryptographic checksum verification, and recovery records
          </p>
        </div>
        <button
          type="button"
          disabled={isRunning}
          onClick={handleTriggerSnapshot}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          <span>{isRunning ? 'Creating Snapshot...' : 'Trigger Encrypted Snapshot'}</span>
        </button>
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

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Stored Snapshots</span>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 font-heading">{backups.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Persisted in BackupRecord ledger</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Latest Archive Size</span>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600 font-heading">{latestSizeKb} KB</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Latest verified encrypted archive</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Cumulative Vault Size</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-primary font-heading">
            {(totalBytes / 1024).toFixed(1)} KB
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">AES-256-GCM encrypted archives</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Database Connection</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-gold-700 font-heading">
            {telemetry?.databaseConnected ? 'PostgreSQL Live' : 'Checking...'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Neon serverless cluster</div>
        </Card>
      </div>

      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-stitch-gold-700" />
              <span>Snapshot Archive &amp; Checksum Ledger</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              SHA-256 checksums recorded upon encrypted archive creation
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
                <th className="p-3.5">Archive Path</th>
                <th className="p-3.5">SHA-256 Checksum</th>
                <th className="p-3.5">Created At</th>
                <th className="p-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No backup snapshots have been created yet. Click &ldquo;Trigger Encrypted Snapshot&rdquo; above.
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3.5 font-mono font-bold text-slate-800">{b.id.slice(0, 12)}...</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                        {b.backupType}
                      </span>
                    </td>
                    <td className="p-3.5 font-bold font-mono text-stitch-primary">
                      {(Number(b.byteSize) / 1024).toFixed(2)} KB
                    </td>
                    <td className="p-3.5 max-w-xs text-slate-600 text-[11px] truncate">{b.encryptedArchivePath}</td>
                    <td className="p-3.5 font-mono text-[10px] text-slate-500 truncate max-w-xs">
                      <span className="bg-slate-100 px-1.5 py-0.5 rounded">{b.sha256Checksum.slice(0, 24)}...</span>
                    </td>
                    <td className="p-3.5 font-mono text-slate-600 whitespace-nowrap">
                      {new Date(b.createdAt).toLocaleString()}
                    </td>
                    <td className="p-3.5 text-right">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        <CheckCircle className="w-3 h-3" />
                        {b.status}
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
