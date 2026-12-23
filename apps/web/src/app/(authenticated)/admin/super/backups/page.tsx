'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle, Clock, Database, FileCheck2, HardDrive, Loader2, Plus, RotateCcw, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { useSuperAdminStore, type BackupEntry } from '@/lib/use-superadmin-store';
import { toast } from '@/lib/toast';

const POLL_MS = 3000;

function size(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const when = (value: string | null) => (value ? new Date(value).toLocaleString() : null);

export default function DatabaseBackupsPage() {
  const { backups, backupSetup, isLoaded, reloadBackups, triggerManualBackup, checkBackup, rehearseBackup } = useSuperAdminStore();
  const [starting, setStarting] = useState<string | null>(null);

  const finished = backups.filter((b) => b.status === 'Completed');
  const running = backups.some((b) => b.status === 'Running');
  const checking = backups.some((b) => b.check?.status === 'Running');
  const lastRehearsal = finished.map((b) => b.restoreVerifiedAt).filter(Boolean).sort().at(-1) ?? null;

  // The work goes on at the server; follow it until it has ended.
  useEffect(() => {
    if (!running && !checking) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(async () => {
        await reloadBackups();
        if (!stopped) next();
      }, POLL_MS);
    };
    next();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [running, checking, reloadBackups]);

  const start = async (key: string, job: () => Promise<{ ok: boolean; data: any }>, started: string, failed: string) => {
    setStarting(key);
    try {
      const { ok, data } = await job();
      if (ok) toast.info(started);
      else toast.error(failed, { description: data?.error?.message || data?.message || (typeof data?.error === 'string' ? data.error : undefined) });
    } catch {
      toast.error(failed, { description: 'The server could not be reached.' });
    } finally {
      setStarting(null);
    }
  };

  const rehearse = async (b: BackupEntry) => {
    const go = await confirmDialog({
      title: 'Test restoring this snapshot?',
      message:
        'The snapshot is restored into the separate recovery database, compared record by record, and then removed from there. The live system is not changed.',
      confirmLabel: 'Start test',
    });
    if (go) {
      await start(b.id, () => rehearseBackup(b.id), 'Restore test started. The result will appear in the list.', 'The restore test did not start');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Database className="w-4 h-4" />
            <span>Database backup</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Database Backup &amp; Disaster Recovery</h1>
          <p className="text-xs text-slate-500 mt-1">
            Encrypted copies of all school records in the database. Uploaded files are stored separately and are not part of a snapshot.
          </p>
        </div>
        <button
          type="button"
          disabled={!isLoaded || running || starting !== null || Boolean(backupSetup?.snapshotProblem)}
          onClick={() =>
            void start('new', triggerManualBackup, 'Snapshot started. You can leave this page; it continues on the server.', 'No snapshot was started')
          }
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors disabled:opacity-50"
        >
          {running || starting === 'new' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          <span>{running ? 'Snapshot in progress' : 'Trigger Encrypted Snapshot'}</span>
        </button>
      </div>

      {backupSetup?.snapshotProblem && (
        <Notice title="Snapshots cannot be made yet">{backupSetup.snapshotProblem}</Notice>
      )}
      {backupSetup?.rehearsalProblem && (
        <Notice title="Restore tests are not available yet">
          {backupSetup.rehearsalProblem} The person who runs the server can add one; the steps are in the disaster recovery guide.
        </Notice>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Stat label="Last good snapshot" value={when(finished[0]?.completedAt ?? finished[0]?.createdAt ?? null) ?? 'None yet'} />
        <Stat label="Size of last snapshot" value={finished[0] ? size(finished[0].byteSize) : '—'} />
        <Stat label="Last successful restore test" value={when(lastRehearsal) ?? 'Never tested'} />
      </div>

      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-stitch-gold-700" />
            <span>Snapshot history</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            The latest 50. Files stay on the server; keep a copy somewhere else as well, in case the server itself is lost.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Started</th>
                <th className="p-3.5">Result</th>
                <th className="p-3.5">Contents</th>
                <th className="p-3.5">Last check</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400">
                    {isLoaded ? 'No snapshot has been made yet.' : 'Loading…'}
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/80 align-top">
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-bold text-slate-800">{when(b.createdAt)}</div>
                      {b.startedBy && <div className="text-[11px] text-slate-500">by {b.startedBy}</div>}
                    </td>
                    <td className="p-3.5 max-w-xs">
                      <Result backup={b} />
                    </td>
                    <td className="p-3.5 text-slate-700">
                      {b.status === 'Completed' ? (
                        <>
                          <div>
                            {b.rowCount !== null ? `${b.rowCount.toLocaleString()} records in ${b.tableCount} tables` : 'Not recorded'}
                          </div>
                          <div className="text-[11px] text-slate-500">{size(b.byteSize)}</div>
                          {b.notIncluded.length > 0 && (
                            <div className="text-[11px] text-amber-700">Not included: {b.notIncluded.join(', ')}</div>
                          )}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="p-3.5 max-w-sm">
                      <LastCheck backup={b} />
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      {b.status === 'Completed' && (
                        <div className="inline-flex flex-col items-stretch gap-1.5">
                          <RowButton
                            icon={FileCheck2}
                            label="Check file"
                            disabled={checking || starting !== null || !b.fileFound || b.keyAvailable === false}
                            onClick={() =>
                              void start(b.id, () => checkBackup(b.id), 'Check started. The result will appear in the list.', 'The check did not start')
                            }
                          />
                          <RowButton
                            icon={RotateCcw}
                            label="Test restore"
                            disabled={
                              checking || starting !== null || !b.fileFound || b.keyAvailable === false || Boolean(backupSetup?.rehearsalProblem)
                            }
                            onClick={() => void rehearse(b)}
                          />
                        </div>
                      )}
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

function Result({ backup: b }: { backup: BackupEntry }) {
  if (b.status === 'Running') {
    return (
      <div role="status">
        <Badge tone="blue" icon={Loader2} spin>
          In progress
        </Badge>
        <div className="mt-2 h-1.5 w-36 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full bg-stitch-primary transition-all" style={{ width: `${b.progress ?? 0}%` }} />
        </div>
      </div>
    );
  }
  if (b.status === 'Failed') {
    return (
      <>
        <Badge tone="red" icon={XCircle}>
          Failed
        </Badge>
        <p className="mt-1 text-[11px] text-red-700">{b.failureReason ?? 'No reason was recorded.'}</p>
      </>
    );
  }
  if (b.fileFound === false) {
    return (
      <Badge tone="red" icon={AlertTriangle}>
        File missing on the server
      </Badge>
    );
  }
  return (
    <>
      <Badge tone="green" icon={CheckCircle}>
        Completed
      </Badge>
      {b.keyAvailable === false && (
        <p className="mt-1 text-[11px] text-red-700">The key this snapshot was made with ({b.keyId}) is not set on the server, so it cannot be opened.</p>
      )}
    </>
  );
}

function LastCheck({ backup: b }: { backup: BackupEntry }) {
  if (b.status !== 'Completed') return <span className="text-slate-400">—</span>;
  if (!b.check) {
    return b.integrityVerifiedAt ? (
      <span className="text-slate-600">Read back and checked when it was made. Restoring has not been tested.</span>
    ) : (
      <span className="text-slate-500">Not checked</span>
    );
  }
  const name = b.check.kind === 'Rehearsal' ? 'Restore test' : 'File check';
  if (b.check.status === 'Running') {
    return (
      <Badge tone="blue" icon={Clock}>
        {name} in progress
      </Badge>
    );
  }
  const passed = b.check.status === 'Passed';
  return (
    <>
      <Badge tone={passed ? 'green' : 'red'} icon={passed ? CheckCircle : XCircle}>
        {name} {passed ? 'passed' : 'failed'}
      </Badge>
      <p className="mt-1 text-[11px] text-slate-600">
        {when(b.check.finishedAt)}
        {b.check.message ? `. ${b.check.message}` : ''}
      </p>
    </>
  );
}

const TONES = { green: 'bg-emerald-50 text-emerald-700', red: 'bg-red-50 text-red-700', blue: 'bg-sky-50 text-sky-700' };

type IconType = React.ComponentType<{ className?: string }>;

function Badge({ tone, icon: Icon, spin, children }: { tone: keyof typeof TONES; icon: IconType; spin?: boolean; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${TONES[tone]}`}>
      <Icon className={`w-3 h-3 ${spin ? 'animate-spin' : ''}`} />
      {children}
    </span>
  );
}

function RowButton({ icon: Icon, label, disabled, onClick }: { icon: IconType; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
    >
      <Icon className="w-3 h-3" /> {label}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4 bg-white border-stitch-border">
      <span className="text-xs font-bold text-slate-500 block">{label}</span>
      <div className="mt-1 text-lg font-extrabold text-slate-900 font-heading">{value}</div>
    </Card>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="note" className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <div>
        <p className="font-bold">{title}</p>
        <p className="mt-0.5">{children}</p>
      </div>
    </div>
  );
}
