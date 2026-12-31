'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { dayText, errorText, recordsApi } from '@/components/student-records/api';
import { toast } from '@/lib/toast';
import { MarkSheetDetails, prepareSheet, type SheetApproval, type SheetComponent, type SheetLine } from './mark-sheet-table';

interface DirectorSheet {
  id: string;
  insteadOf: 'DepartmentHead' | 'HeadOfGrade';
  examinationName: string;
  subjectName: string;
  sectionName: string;
  submittedByName: string;
  submittedAt: string;
  components: SheetComponent[];
  lines: SheetLine[];
  approvals: SheetApproval[];
}

const STEP = {
  DepartmentHead: { reason: 'The Department Head entered these marks.', next: 'Head of Grade' },
  HeadOfGrade: { reason: 'The Head of Grade entered these marks, or already approved them as Department Head.', next: 'Registrar' },
} as const;

/** The Director approves or returns the marks a head may not decide themselves. */
export function DirectorMarks() {
  const [sheets, setSheets] = useState<DirectorSheet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setSheets((await recordsApi<{ sheets: DirectorSheet[] }>('/api/v1/director/marks')).sheets);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useEffect(() => void load(), [load]);
  useRealtimeSync(['academics', 'results'], () => void load());

  const decide = async (s: DirectorSheet, decision: 'Approved' | 'Returned', comments?: string) => {
    setBusy(true);
    try {
      const { status } = await recordsApi<{ status: string }>('/api/v1/director/marks', { markSubmissionId: s.id, decision, comments });
      toast.success(
        decision === 'Returned'
          ? `Returned to ${s.submittedByName}, who can now correct the marks.`
          : `Approved. The next step is the ${status === 'GradeApproved' ? 'Registrar' : 'grade approval'}.`,
      );
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
      void load();
    }
  };
  const approve = async (s: DirectorSheet) => {
    if (await confirmDialog({ title: `Approve the ${s.subjectName} marks of ${s.sectionName}?`, message: `Entered by ${s.submittedByName}.`, confirmLabel: 'Approve marks' })) await decide(s, 'Approved');
  };
  const sendBack = async (s: DirectorSheet) => {
    const reason = await promptDialog({ title: `Return to ${s.submittedByName}`, label: 'What should be corrected?', required: true, minLength: 5, confirmLabel: 'Return marks' });
    if (reason !== null) await decide(s, 'Returned', reason);
  };

  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</p>;
  if (!sheets) return <p className="text-sm text-slate-500">Loading…</p>;
  if (sheets.length === 0) return <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-600">No marks are waiting for you.</Card>;

  return (
    <div className="space-y-4">
      {sheets.map((s) => {
        const { comps, lines, incomplete } = prepareSheet(s);
        const average = lines.length ? Math.round((lines.reduce((n, l) => n + Number(l.totalWeightedScore), 0) / lines.length) * 10) / 10 : 0;
        return (
          <Card key={s.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">{s.subjectName} · {s.sectionName}</h2>
                <p className="mt-1 text-sm text-slate-700">{s.examinationName}</p>
                <p className="mt-1 text-xs text-slate-600">
                  Entered by <strong>{s.submittedByName}</strong> on {dayText(s.submittedAt)} · {lines.length} students · Class average <strong>{average} / 100</strong>
                </p>
                <p className="mt-1 text-xs text-slate-600">{STEP[s.insteadOf].reason} After your approval: {STEP[s.insteadOf].next}.</p>
                {incomplete > 0 && <p className="mt-1 text-xs font-bold text-red-700">{incomplete} student(s) have missing marks, so this cannot be approved yet.</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button size="sm" variant="outline" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)} className="text-xs font-bold">
                  {open === s.id ? 'Hide marks' : 'View marks'}
                </Button>
                <Button size="sm" disabled={busy || incomplete > 0 || lines.length === 0} onClick={() => void approve(s)} className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold">
                  Approve
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void sendBack(s)} className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold">
                  Return to teacher
                </Button>
              </div>
            </div>
            {open === s.id && <MarkSheetDetails comps={comps} lines={lines} approvals={s.approvals} />}
          </Card>
        );
      })}
    </div>
  );
}
