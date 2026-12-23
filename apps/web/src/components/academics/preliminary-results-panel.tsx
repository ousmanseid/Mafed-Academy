'use client';

import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Clock, Filter, MessageSquareWarning, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';

type Stage = 'WithTeacher' | 'WithDepartmentHead' | 'WithGradeHead' | 'WithRegistrar' | 'Official';

interface PrelimComponent {
  assessmentComponentId: string;
  name: string;
  category: 'test' | 'assignment' | 'final' | null;
  maxScore: number;
  score: number | null;
  savedAt: string | null;
}

interface PrelimCourse {
  subjectId: string;
  subjectName: string;
  courseCode: string;
  stage: Stage;
  stageLabel: string;
  official: boolean;
  components: PrelimComponent[];
  total: number | null;
  maxTotal: number;
  missingComponents: string[];
  canComplain: boolean;
}

interface PrelimExam {
  examinationId: string;
  name: string;
  status: string;
  semester: 'Semester 1' | 'Semester 2' | null;
  courses: PrelimCourse[];
}

interface Complaint {
  id: string;
  examinationId: string;
  subjectId: string;
  subjectName: string | null;
  courseCode: string | null;
  assessmentComponentId: string | null;
  assessmentName: string | null;
  description: string;
  status: 'Open' | 'Corrected' | 'Rejected' | 'Withdrawn';
  scoreAtSubmission: number | null;
  correctedScore: number | null;
  response: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

interface PrelimData {
  label: string;
  examinations: PrelimExam[];
  complaints: Complaint[];
}

const STAGE_STYLE: Record<Stage, string> = {
  WithTeacher: 'bg-amber-50 text-amber-800 border-amber-200',
  WithDepartmentHead: 'bg-sky-50 text-sky-800 border-sky-200',
  WithGradeHead: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  WithRegistrar: 'bg-violet-50 text-violet-800 border-violet-200',
  Official: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const COMPLAINT_STYLE: Record<Complaint['status'], string> = {
  Open: 'bg-amber-50 text-amber-800 border-amber-200',
  Corrected: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Rejected: 'bg-slate-100 text-slate-700 border-slate-200',
  Withdrawn: 'bg-slate-50 text-slate-500 border-slate-200',
};

function errorText(json: any, fallback: string) {
  return json?.error?.message || json?.message || (typeof json?.error === 'string' ? json.error : '') || fallback;
}

function fmt(n: number | null | undefined) {
  return n === null || n === undefined ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
}

/**
 * Preliminary results: marks the teacher has saved, before Department Head approval. Never official: each course
 * carries the stage of the approval chain. Students may question a mark while it is still with the teacher.
 */
export function PreliminaryResultsPanel({ studentId, canComplain }: { studentId?: string; canComplain: boolean }) {
  const [data, setData] = useState<PrelimData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [semester, setSemester] = useState<'all' | 'Semester 1' | 'Semester 2'>('all');
  const [subject, setSubject] = useState('all');
  const [assessment, setAssessment] = useState<'all' | 'test' | 'assignment' | 'final'>('all');
  const [complainFor, setComplainFor] = useState<{ exam: PrelimExam; course: PrelimCourse } | null>(null);

  const url = `/api/v1/results/preliminary/me${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`;
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    const res = await showThenRefresh<any>(
      url,
      (json) => {
        if (mine !== seq.current || json?.success === false) return;
        setData((json?.data ?? json) as PrelimData);
        setError(null);
        setLoading(false);
      },
      { fresh: true, fallbackError: 'Could not load preliminary results.' },
    );
    if (mine !== seq.current) return;
    if (!res.ok) setError(res.error);
    else if ((res.data as any)?.success === false) setError(errorText(res.data, 'Could not load preliminary results.'));
    setLoading(false);
  }, [url]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  // A teacher saving marks or answering a complaint refreshes this view without a page reload.
  useRealtimeSync(['academics', 'notifications'], () => void load());

  const subjects = useMemo(() => {
    const map = new Map<string, string>();
    data?.examinations.forEach((e) => e.courses.forEach((c) => map.set(c.subjectId, c.subjectName)));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);

  const exams = useMemo(
    () =>
      (data?.examinations ?? [])
        .filter((e) => semester === 'all' || e.semester === semester)
        .map((e) => ({ ...e, courses: e.courses.filter((c) => subject === 'all' || c.subjectId === subject) }))
        .filter((e) => e.courses.length > 0)
        // Newest semester first, then the order the server returns (newest examination first).
        .sort((a, b) => (b.semester ?? '').localeCompare(a.semester ?? '')),
    [data, semester, subject],
  );

  const showCol = (cat: 'test' | 'assignment' | 'final') => assessment === 'all' || assessment === cat;

  const withdraw = async (c: Complaint) => {
    const res = await fetch(`/api/v1/results/complaints/${encodeURIComponent(c.id)}/withdraw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: '{}',
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      toast.error('Complaint not withdrawn', { description: errorText(json, 'Please try again.') });
      return;
    }
    toast.success('Complaint withdrawn');
    void load();
  };

  if (loading && !data) {
    return <div className="p-6 text-xs text-slate-500">Loading preliminary results…</div>;
  }
  if (error && !data) {
    return (
      <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800 flex items-center justify-between gap-3">
        <span>{error}</span>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw className="w-3.5 h-3.5 mr-1" /> Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
        <div>
          <strong className="block text-[13px]">{data?.label ?? 'Preliminary Result – Awaiting Department Head Approval'}</strong>
          These marks were saved by your teacher and are <strong>not official</strong>. They may still change during the Department
          Head, Grade Head and Registrar review. Official results appear under Results once the Registrar publishes them.
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Filter className="w-3.5 h-3.5 text-slate-400" />
        <select aria-label="Semester" value={semester} onChange={(e) => setSemester(e.target.value as typeof semester)} className="h-8 rounded-lg border border-slate-200 px-2 bg-white">
          <option value="all">All semesters</option>
          <option value="Semester 2">Semester 2</option>
          <option value="Semester 1">Semester 1</option>
        </select>
        <select aria-label="Course" value={subject} onChange={(e) => setSubject(e.target.value)} className="h-8 rounded-lg border border-slate-200 px-2 bg-white">
          <option value="all">All courses</option>
          {subjects.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <select aria-label="Assessment type" value={assessment} onChange={(e) => setAssessment(e.target.value as typeof assessment)} className="h-8 rounded-lg border border-slate-200 px-2 bg-white">
          <option value="all">All assessments</option>
          <option value="test">Test</option>
          <option value="assignment">Assignment</option>
          <option value="final">Final Examination</option>
        </select>
        <Button size="sm" variant="ghost" onClick={() => void load()} className="ml-auto text-xs">
          <RefreshCw className="w-3.5 h-3.5 mr-1" /> Refresh
        </Button>
      </div>

      {exams.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
          No preliminary marks yet. They appear here as soon as your teachers save them.
        </div>
      ) : (
        exams.map((exam) => (
          <div key={exam.examinationId} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
              <div className="text-sm font-bold text-slate-900">
                {exam.semester ?? 'Semester'} · {exam.name}
              </div>
              <span className="text-[11px] text-slate-500">Marks as saved by your teachers</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-slate-500 bg-white">
                  <tr className="border-b border-slate-100">
                    <th className="text-left px-4 py-2">Course</th>
                    {showCol('test') && <th className="text-right px-2 py-2">Test</th>}
                    {showCol('assignment') && <th className="text-right px-2 py-2">Assignment</th>}
                    {showCol('final') && <th className="text-right px-2 py-2">Final exam</th>}
                    <th className="text-right px-2 py-2">Total</th>
                    <th className="text-left px-3 py-2">Status</th>
                    {canComplain && <th className="px-3 py-2" />}
                  </tr>
                </thead>
                <tbody>
                  {exam.courses.map((c) => {
                    const byCat = (cat: string) => c.components.find((x) => x.category === cat);
                    const cell = (cat: 'test' | 'assignment' | 'final') => {
                      const comp = byCat(cat);
                      return (
                        <td className="text-right px-2 py-2 font-mono">
                          {c.official ? '—' : comp ? (
                            <span>
                              {fmt(comp.score)}
                              <span className="text-slate-400"> / {fmt(comp.maxScore)}</span>
                            </span>
                          ) : (
                            <span className="text-slate-300">n/a</span>
                          )}
                        </td>
                      );
                    };
                    return (
                      <tr key={c.subjectId} className="border-b border-slate-50 last:border-0">
                        <td className="px-4 py-2">
                          <div className="font-semibold text-slate-900">{c.subjectName}</div>
                          <div className="font-mono text-[10px] text-slate-400">{c.courseCode}</div>
                        </td>
                        {showCol('test') && cell('test')}
                        {showCol('assignment') && cell('assignment')}
                        {showCol('final') && cell('final')}
                        <td className="text-right px-2 py-2 font-mono font-bold">
                          {c.official ? '—' : c.total !== null ? `${fmt(c.total)} / ${fmt(c.maxTotal)}` : <span className="text-slate-400 font-normal">pending</span>}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${STAGE_STYLE[c.stage]}`}>
                            {c.stage === 'Official' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                            {c.official ? 'Official – see Results' : c.stageLabel.replace('Preliminary Result – ', '')}
                          </span>
                        </td>
                        {canComplain && (
                          <td className="px-3 py-2 text-right">
                            {c.canComplain ? (
                              <Button size="sm" variant="outline" className="h-7 text-[11px] whitespace-nowrap" onClick={() => setComplainFor({ exam, course: c })}>
                                <MessageSquareWarning className="w-3.5 h-3.5 mr-1" /> Question a mark
                              </Button>
                            ) : null}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}

      {(data?.complaints?.length ?? 0) > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="px-4 py-2.5 border-b border-slate-200 text-sm font-bold text-slate-900">
            {canComplain ? 'My result complaints' : 'Result complaints'}
          </div>
          <ul className="divide-y divide-slate-100">
            {data!.complaints.map((c) => (
              <li key={c.id} className="px-4 py-3 text-xs space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${COMPLAINT_STYLE[c.status]}`}>{c.status}</span>
                  <span className="font-semibold text-slate-900">
                    {c.subjectName ?? 'Course'} · {c.assessmentName ?? 'Course total'}
                  </span>
                  <span className="text-slate-400">{new Date(c.createdAt).toLocaleDateString()}</span>
                  {canComplain && c.status === 'Open' && (
                    <button type="button" onClick={() => void withdraw(c)} className="ml-auto text-[11px] text-slate-500 hover:text-red-600">
                      Withdraw
                    </button>
                  )}
                </div>
                <p className="text-slate-600">{c.description}</p>
                {c.status === 'Corrected' && (
                  <p className="text-emerald-700">
                    Mark corrected from {fmt(c.scoreAtSubmission)} to {fmt(c.correctedScore)}.
                  </p>
                )}
                {c.response && <p className="text-slate-700"><strong>Teacher:</strong> {c.response}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {complainFor && (
        <ComplaintDialog
          exam={complainFor.exam}
          course={complainFor.course}
          onClose={() => setComplainFor(null)}
          onSubmitted={() => {
            setComplainFor(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function ComplaintDialog({
  exam,
  course,
  onClose,
  onSubmitted,
}: {
  exam: PrelimExam;
  course: PrelimCourse;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const marked = course.components.filter((c) => c.score !== null);
  const [componentId, setComponentId] = useState<string>(marked[0]?.assessmentComponentId ?? '');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (description.trim().length < 10) {
      setError('Describe the problem with the mark (at least 10 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/results/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          examinationId: exam.examinationId,
          subjectId: course.subjectId,
          assessmentComponentId: componentId || undefined,
          description: description.trim(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        const msg = errorText(json, 'Your complaint was not sent.');
        setError(msg);
        toast.error('Complaint not sent', { description: msg });
        return;
      }
      toast.success('Complaint sent to your teacher', { description: `${course.subjectName}: you will be notified when it is reviewed.` });
      onSubmitted();
    } finally {
      setBusy(false);
    }
  };

  // Rendered on <body> so the overlay covers the whole app (sidebar and header included).
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Question a mark">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Question a mark</h3>
            <p className="text-xs text-slate-500">
              {course.subjectName} · {exam.semester ?? ''} · {exam.name}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <label className="block text-xs">
          <span className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Assessment</span>
          <select value={componentId} onChange={(e) => setComponentId(e.target.value)} className="w-full h-9 rounded-lg border border-slate-200 px-2 bg-white">
            {marked.map((c) => (
              <option key={c.assessmentComponentId} value={c.assessmentComponentId}>
                {c.name} — {fmt(c.score)} / {fmt(c.maxScore)}
              </option>
            ))}
            <option value="">Course total</option>
          </select>
        </label>
        <label className="block text-xs">
          <span className="block text-[11px] font-bold text-slate-600 uppercase mb-1">What is wrong?</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="For example: my marked paper shows 45 but the portal shows 40."
            className="w-full rounded-lg border border-slate-200 p-2"
          />
        </label>
        <p className="text-[11px] text-slate-500">Your teacher reviews the mark. You cannot change marks yourself; corrections are made by your teacher and recorded.</p>
        {error && <p className="text-xs text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send to teacher'}</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
