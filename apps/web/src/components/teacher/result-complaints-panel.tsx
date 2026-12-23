'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { readable } from '@/lib/display-text';
import { showThenRefresh } from '@/lib/client-cache';
import { CheckCircle2, MessageSquareWarning, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';

interface TeacherComplaint {
  id: string;
  examinationId: string;
  examinationName: string;
  subjectName: string | null;
  courseCode: string | null;
  sectionName: string;
  studentName: string;
  studentCode: string;
  assessmentComponentId: string | null;
  assessmentName: string | null;
  description: string;
  status: 'Open' | 'Corrected' | 'Rejected' | 'Withdrawn';
  scoreAtSubmission: number | null;
  correctedScore: number | null;
  currentScore: number | null;
  maxScore: number | null;
  response: string | null;
  sheetStatus: string;
  canCorrect: boolean;
  createdAt: string;
}

function errorText(json: any, fallback: string) {
  return json?.error?.message || json?.message || (typeof json?.error === 'string' ? json.error : '') || fallback;
}

/**
 * Students' questions about preliminary marks in the teacher's classes. The teacher corrects the mark (saved
 * through the gradebook, audited) or explains why it stands. Shown only when there is something to review.
 */
export function ResultComplaintsPanel({ onMarksChanged }: { onMarksChanged?: () => void }) {
  const [items, setItems] = useState<TeacherComplaint[]>([]);
  const [showClosed, setShowClosed] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null);
  const [score, setScore] = useState('');
  const [response, setResponse] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    // Offline or the server is unreachable: keep the last list; the next realtime event or visit retries.
    await showThenRefresh<any>(
      '/api/v1/results/complaints/teacher',
      (json) => {
        if (json?.success !== false) setItems((json?.data ?? json ?? []) as TeacherComplaint[]);
      },
      { fresh: true },
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['academics', 'notifications'], () => void load());

  const open = items.filter((c) => c.status === 'Open');
  const visible = showClosed ? items : open;
  if (items.length === 0) return null;

  const resolve = async (c: TeacherComplaint, decision: 'Corrected' | 'Rejected') => {
    if (busy) return;
    if (response.trim().length < 3) {
      toast.warning('Write a short response for the student');
      return;
    }
    if (decision === 'Corrected' && score.trim() === '') {
      toast.warning('Enter the corrected mark');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/results/complaints/${encodeURIComponent(c.id)}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ decision, response: response.trim(), ...(decision === 'Corrected' ? { correctedScore: Number(score) } : {}) }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        toast.error('Complaint not answered', { description: errorText(json, 'Please try again.') });
        return;
      }
      toast.success(decision === 'Corrected' ? 'Mark corrected' : 'Complaint answered', {
        description: `${c.studentName} · ${c.subjectName ?? ''} — the student has been notified.`,
      });
      setAnswering(null);
      setScore('');
      setResponse('');
      await load();
      if (decision === 'Corrected') onMarksChanged?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <MessageSquareWarning className="w-4 h-4 text-amber-700" />
        <h2 className="text-sm font-bold text-slate-900">Result complaints</h2>
        <span className="rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5">{open.length} open</span>
        <label className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-600">
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show answered
        </label>
        <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => void load()}>
          <RefreshCw className="w-3.5 h-3.5" />
        </Button>
      </div>
      <p className="text-[11px] text-slate-600">
        Students questioned these preliminary marks. Review each one before you submit the marks to the Department Head; corrections
        are saved to the gradebook and recorded in the audit history.
      </p>
      {visible.length === 0 ? (
        <p className="text-xs text-slate-500">No open complaints.</p>
      ) : (
        <ul className="space-y-2">
          {visible.map((c) => (
            <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-slate-900">{c.studentName}</strong>
                <span className="font-mono text-[10px] text-slate-400">{c.studentCode}</span>
                <span className="text-slate-500">
                  {c.subjectName} · {c.sectionName} · {c.examinationName}
                </span>
                <span className="ml-auto rounded-md border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">{readable(c.status)}</span>
              </div>
              <div className="text-slate-700">
                <strong>{c.assessmentName ?? 'Course total'}</strong>
                {c.currentScore !== null && (
                  <span className="font-mono">
                    {' '}
                    — current mark {c.currentScore}
                    {c.maxScore !== null ? ` / ${c.maxScore}` : ''}
                  </span>
                )}
              </div>
              <p className="text-slate-600">“{c.description}”</p>
              {c.status !== 'Open' && c.response && (
                <p className="text-slate-700">
                  <strong>Your answer:</strong> {c.response}
                  {c.status === 'Corrected' && ` (${c.scoreAtSubmission} → ${c.correctedScore})`}
                </p>
              )}
              {c.status === 'Open' &&
                (answering === c.id ? (
                  <div className="flex flex-wrap items-end gap-2 pt-1">
                    {c.canCorrect && (
                      <label className="text-[11px]">
                        <span className="block text-slate-500">Corrected mark{c.maxScore !== null ? ` (0–${c.maxScore})` : ''}</span>
                        <input
                          type="number"
                          min={0}
                          max={c.maxScore ?? undefined}
                          step="0.5"
                          value={score}
                          onChange={(e) => setScore(e.target.value)}
                          className="h-8 w-24 rounded-lg border border-slate-200 px-2"
                        />
                      </label>
                    )}
                    <label className="text-[11px] flex-1 min-w-[200px]">
                      <span className="block text-slate-500">Response to the student</span>
                      <input
                        value={response}
                        onChange={(e) => setResponse(e.target.value)}
                        className="h-8 w-full rounded-lg border border-slate-200 px-2"
                        placeholder="e.g. Re-marked the paper: 45 is correct."
                      />
                    </label>
                    {c.canCorrect && (
                      <Button size="sm" disabled={busy} className="h-8 text-[11px]" onClick={() => void resolve(c, 'Corrected')}>
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Correct mark
                      </Button>
                    )}
                    <Button size="sm" variant="outline" disabled={busy} className="h-8 text-[11px]" onClick={() => void resolve(c, 'Rejected')}>
                      <XCircle className="w-3.5 h-3.5 mr-1" /> Mark stands
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 text-[11px]" onClick={() => setAnswering(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => {
                        setAnswering(c.id);
                        setScore(c.currentScore !== null ? String(c.currentScore) : '');
                        setResponse('');
                      }}
                    >
                      Review
                    </Button>
                    {!c.canCorrect && c.assessmentComponentId && (
                      <span className="text-[11px] text-slate-500">
                        The marks are {c.sheetStatus === 'Submitted' ? 'with the Department Head' : 'locked'}; ask for the sheet to be returned to correct it.
                      </span>
                    )}
                  </div>
                ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
