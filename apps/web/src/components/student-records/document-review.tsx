'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { yearLabel } from '@/lib/display-text';
import { dayText, errorText, recordsApi } from './api';

interface Semester { value: number | null; total: number | null; rank: number | null; previousSchool: { schoolName: string | null; rank: string | null } | null }
interface Previous { score: number; maxMarks: number }
interface Review {
  status: string;
  directorApproval: 'Optional' | 'Required';
  issues: string[];
  warnings: string[];
  clearance: { policy: string; outstandingEtb: number };
  content: {
    student: { fullName: string; studentCode: string; dateOfBirth: string | null };
    studentStatus: string;
    years: Array<{
      enrollmentId: string; grade: string; academicYear: string; complete: boolean; outcome: string; promotion: string;
      subjects: Array<{ name: string; semester1: number | null; semester2: number | null; final: number | null; semester1Previous: Previous | null; semester2Previous: Previous | null }>;
      semester1: Semester; semester2: Semester; annualTotal: number | null; annualAverage: number | null; rank: { position: number | null } | null;
    }>;
    previousSchools: Array<{ gradeName: string; academicYear: string; schoolName: string | null }>;
  };
}
const v = (n: number | null | undefined) => (n === null || n === undefined ? '–' : Number.isInteger(n) ? n : n.toFixed(2));
const sem = (n: number | null, p: Previous | null) => (p ? `${v(p.score)}${p.maxMarks !== 100 ? ` / ${v(p.maxMarks)}` : ''}` : v(n));
const rank = (s: Semester) => (s.previousSchool ? s.previousSchool.rank ?? '–' : s.rank ?? '–');

/**
 * What a transcript or graduation certificate will contain, before it is issued: one table per grade, and what
 * still stands in the way. `children` draws the decision for the caller's role.
 */
export function DocumentReview({ requestId, refreshKey, children }: { requestId: string; refreshKey?: string; children: (ready: boolean, directorApproval: 'Optional' | 'Required') => React.ReactNode }) {
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    let live = true;
    setError(null);
    recordsApi<Review>(`/api/v1/official-documents/requests/${requestId}/review`).then((r) => live && setReview(r), (e) => live && setError(errorText(e)));
    return () => { live = false; };
  }, [requestId]);
  useEffect(load, [load, refreshKey]);

  if (error) return <p role="alert" className="text-xs text-rose-700">{error} <button type="button" className="underline" onClick={load}>Retry</button></p>;
  if (!review) return <p role="status" className="text-xs text-slate-500">Loading the results to print…</p>;
  const { content: c } = review;
  return (
    <div className="space-y-3 text-xs" data-testid="document-review">
      <p>{c.student.fullName} · {c.student.studentCode} · born {dayText(c.student.dateOfBirth)}</p>
      {review.issues.length > 0 && <ul role="alert" className="list-disc space-y-1 rounded-lg border border-rose-200 bg-rose-50 py-2 pl-6 pr-3 text-rose-800">{review.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
      {review.warnings.length > 0 && <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 py-2 pl-6 pr-3 text-amber-900">{review.warnings.map((i) => <li key={i}>{i}</li>)}</ul>}
      {c.previousSchools.length > 0 && <p>Previous schools: {c.previousSchools.map((p) => `${p.gradeName} (${p.schoolName ?? 'school not recorded'})`).join(', ')}</p>}
      {c.years.map((y) => (
        <details key={y.enrollmentId} open={c.years.length === 1}>
          <summary className="cursor-pointer font-semibold text-[#0B1843]">{y.grade}, {yearLabel(y.academicYear)}: average {v(y.annualAverage)}{y.complete ? '' : ' (not complete)'}</summary>
          <div className="mt-2 overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="register-table">
              <thead><tr><th>Subject</th><th className="mid sem">Semester 1</th><th className="mid sem">Semester 2</th><th className="mid avg">Annual Average</th></tr></thead>
              <tbody>
                {y.subjects.map((s) => <tr key={s.name}><th scope="row">{s.name}</th><td className="num sem">{sem(s.semester1, s.semester1Previous)}</td><td className="num sem">{sem(s.semester2, s.semester2Previous)}</td><td className="num avg">{v(s.final)}</td></tr>)}
                <tr data-total="total" data-first=""><th scope="row">TOTAL</th><td className="num sem">{v(y.semester1.total)}</td><td className="num sem">{v(y.semester2.total)}</td><td className="num avg">{v(y.annualTotal)}</td></tr>
                <tr data-total="grade"><th scope="row">RANK</th><td className="num sem">{rank(y.semester1)}</td><td className="num sem">{rank(y.semester2)}</td><td className="num avg">{v(y.rank?.position)}</td></tr>
              </tbody>
            </table>
          </div>
        </details>
      ))}
      {children(review.issues.length === 0, review.directorApproval)}
    </div>
  );
}

/** Registrar: confirms the checks and issues the document, or sends it to the Director where school policy asks for that. */
export function VerifyDocument({ requestId, onDone }: { requestId: string; onDone: (issued: boolean) => void }) {
  const [reviewed, setReviewed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verify = async (issue: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await recordsApi(`/api/v1/official-documents/requests/${requestId}/verify`, { reviewed, issue });
      onDone(issue);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <DocumentReview requestId={requestId}>
      {(ready, directorApproval) => (
        <div className="space-y-2">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5" checked={reviewed} disabled={!ready} onChange={(e) => setReviewed(e.target.checked)} />
            I checked the student, every grade and year, the marks, totals, averages, ranks and the clearance.
          </label>
          {error && <p role="alert" className="text-rose-700">{error}</p>}
          <Button size="sm" disabled={!ready || !reviewed || saving} onClick={() => void verify(directorApproval === 'Optional')}>{saving ? 'Saving…' : directorApproval === 'Optional' ? 'Verify and issue' : 'Verify and send to the Director'}</Button>
        </div>
      )}
    </DocumentReview>
  );
}
