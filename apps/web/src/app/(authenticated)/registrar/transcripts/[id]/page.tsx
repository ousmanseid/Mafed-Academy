'use client';

import { yearLabel } from '@/lib/display-text';
import React, { useEffect, useState } from 'react';
import Link from '@/components/ui/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { errorText, recordsApi } from '@/components/student-records/api';
import { toast } from '@/lib/toast';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { approvalLabel, decisionLabel } from '@/components/academics/outcome-badge';
import { SCHOOL_EMAIL } from '@/lib/school-contact';
import { showThenRefresh } from '@/lib/client-cache';
import { HistorySummaryRows, type HistoryEntry } from '@/components/academics/academic-record-views';
import { SchoolStamp } from '@/components/signatures/school-stamp';

interface TranscriptSemester {
  value: number | null;
  rank: number | null;
  cohortSize: number | null;
  total: number | null;
  maxTotal: number | null;
  previousSchool: { schoolName: string | null; rank: string | null } | null;
}

interface PreviousMark {
  score: number;
  maxMarks: number;
}

interface TranscriptYear {
  enrollmentId: string;
  academicYear: string;
  grade: string;
  section: string | null;
  subjects: Array<{ name: string; code: string; semester1: number | null; semester2: number | null; final: number | null; semester1Previous: PreviousMark | null; semester2Previous: PreviousMark | null }>;
  complete: boolean;
  semester1: TranscriptSemester;
  semester2: TranscriptSemester;
  averageBasis: 'both' | 'with_previous_school' | 'awaiting_previous_school';
  annualAverage: number | null;
  annualTotal: number | null;
  annualMaximum: number;
  rank: { position: number | null; of: number | null } | null;
  outcome: string;
  promotion: string;
  supplementaryApplied: boolean;
}

interface Transcript {
  student: { studentCode: string; fullName: string; gender: string | null; dateOfBirth: string | null };
  years: TranscriptYear[];
  yearsWithoutResults: Array<{ academicYear: string; grade: string }>;
  previousSchools: HistoryEntry[];
  overall: { completedYears: number; average: number | null };
  passMark: number;
  generatedAt: string;
}

const mark = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(2));
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
/** A mark of another school is printed as that school gave it, with its own scale. */
const semesterMark = (value: number | null, previous: PreviousMark | null) =>
  previous ? `${mark(previous.score)}${previous.maxMarks !== 100 ? ` / ${mark(previous.maxMarks)}` : ''}` : mark(value);
const semesterTotal = (s: TranscriptSemester) => (s.previousSchool && s.maxTotal && s.total !== null ? `${mark(s.total)} / ${mark(s.maxTotal)}` : mark(s.total));
const semesterRank = (s: TranscriptSemester) => {
  const rank = s.previousSchool ? s.previousSchool.rank : s.rank;
  return rank ? `${rank}${!s.previousSchool && s.cohortSize ? ` / ${s.cohortSize}` : ''}` : '—';
};

/** Marks of other schools exactly as recorded, with their own scale. */
function PreviousSchools({ entries }: { entries: HistoryEntry[] }) {
  const scaled = (value: number | null | undefined, max?: number | null) => (value === null || value === undefined ? '—' : `${mark(value)}${max && max !== 100 ? ` / ${max}` : ''}`);
  return (
    <div className="space-y-4">
      {entries.map((e) => (
        <div key={e.key} className="break-inside-avoid">
          <h3 className="mb-1 font-semibold">
            {e.isMinistryExam ? 'Grade 8 Ministry Examination' : e.gradeName}, {yearLabel(e.academicYear)} — {e.schoolName || 'School not recorded'}
          </h3>
          {e.isMinistryExam && e.ministry ? (
            <p>Result: <strong>{e.ministry.score !== null ? `${mark(e.ministry.score)} / ${mark(e.ministry.maxScore)}` : 'not recorded'}</strong></p>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="register-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th className="mid sem w-32">Semester 1</th>
                  <th className="mid sem w-32">Semester 2</th>
                  <th className="mid avg w-32">Annual Average</th>
                </tr>
              </thead>
              <tbody>
                {e.subjects.map((s) => (
                  <tr key={s.subjectName}>
                    <th scope="row">{s.subjectName}</th>
                    <td className="num sem">{scaled(s.semester1, s.maxMarks)}</td>
                    <td className="num sem">{scaled(s.semester2, s.maxMarks)}</td>
                    <td className="num avg">{scaled(s.yearlyAverage ?? s.score, s.maxMarks)}</td>
                  </tr>
                ))}
                <HistorySummaryRows entry={e} />
              </tbody>
            </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** The student's published results for reading and checking. The official transcript is issued from a request. */
export default function TranscriptPage({ params }: { params: { id: string } }) {
  const [data, setData] = useState<Transcript | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const router = useRouter();

  const requestOfficial = async () => {
    setRequesting(true);
    try {
      await recordsApi('/api/v1/student-services/documents/request', { studentId: params.id, docType: 'Transcript', purpose: 'Opened by the Registrar' });
      router.push('/registrar/requests');
    } catch (err) {
      toast.error(errorText(err));
      setRequesting(false);
    }
  };

  useEffect(() => {
    let live = true;
    void showThenRefresh<any>(
      `/api/v1/registrar/students/${encodeURIComponent(params.id)}/transcript`,
      (body) => live && body?.data && setData(body.data),
      { fresh: true, fallbackError: 'The transcript could not be loaded.' },
    ).then((res) => live && setError(res.ok ? null : res.error || 'The transcript could not be loaded.'));
    return () => { live = false; };
  }, [params.id]);

  // The file name offered by "Save as PDF".
  useEffect(() => {
    if (!data) return;
    const before = document.title;
    document.title = `Transcript ${data.student.studentCode} ${data.student.fullName}`;
    return () => { document.title = before; };
  }, [data]);

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-12 print:pb-0">
      <div className="flex items-center justify-between gap-3" data-print-hide>
        <Link href="/registrar/transcripts" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B1843] hover:underline">
          <ArrowLeft className="h-4 w-4" /> Transcripts
        </Link>
        <div className="flex gap-2">
        <Button disabled={!data || data.years.length === 0 || requesting} onClick={() => void requestOfficial()} className="text-sm">{requesting ? 'Opening…' : 'Prepare official transcript'}</Button>
        <Button variant="outline" disabled={!data || data.years.length + data.previousSchools.length === 0 || Boolean(error)} onClick={() => window.print()} className="text-sm">
          <Printer className="mr-2 h-4 w-4" /> Print working copy
        </Button>
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" data-print-hide>{error}</p>}
      {!data && !error && <p role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading the transcript…</p>}

      {data && (
        <article className="rounded-xl border border-slate-200 bg-white p-8 text-[13px] text-slate-900 print:rounded-none print:border-0 print:p-0" data-testid="transcript">
          <header className="flex items-center gap-4 border-b-2 border-[#0B1843] pb-4">
            <Image src="/images/mafed-crest.png" alt="" width={64} height={64} priority />
            <div className="flex-1">
              <p className="font-heading text-xl font-extrabold text-[#0B1843]">Mafed Academy</p>
              <p className="text-xs text-slate-600">Bole Bulbula, Addis Ababa, Ethiopia · {SCHOOL_EMAIL}</p>
            </div>
            <h1 className="text-right text-lg font-bold">Academic Record<br /><span className="text-sm font-semibold text-slate-600">Working copy, not official</span></h1>
          </header>

          <dl className="grid grid-cols-2 gap-x-8 gap-y-1.5 py-4">
            {[
              ['Student', data.student.fullName],
              ['Student ID', data.student.studentCode],
              ['Date of birth', day(data.student.dateOfBirth)],
              ['Gender', data.student.gender || '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-2"><dt className="w-28 text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>
            ))}
          </dl>

          {data.years.length === 0 && <p className="border-y border-slate-200 py-6 text-center text-slate-600">No results of this student have been published yet.</p>}

          {data.years.map((y) => (
            <section key={y.enrollmentId} className="mt-4 break-inside-avoid">
              <h2 className="mb-1.5 font-bold text-[#0B1843]">{y.grade}{y.section ? `, ${y.section}` : ''} — Academic year {yearLabel(y.academicYear)}</h2>
              <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
              <table className="register-table">
                <thead>
                  <tr>
                    <th>Subject</th>
                    <th className="mid sem w-32">Semester 1</th>
                    <th className="mid sem w-32">Semester 2</th>
                    <th className="mid avg w-32">Annual Average</th>
                  </tr>
                </thead>
                <tbody>
                  {y.subjects.map((s) => (
                    <tr key={s.name + s.code}>
                      <th scope="row">{s.name}</th>
                      <td className="num sem">{semesterMark(s.semester1, s.semester1Previous)}</td>
                      <td className="num sem">{semesterMark(s.semester2, s.semester2Previous)}</td>
                      <td className="num avg">{mark(s.final)}</td>
                    </tr>
                  ))}
                  <tr data-total="total" data-first="">
                    <th scope="row">TOTAL</th>
                    <td className="num sem">{semesterTotal(y.semester1)}</td>
                    <td className="num sem">{semesterTotal(y.semester2)}</td>
                    <td className="num avg">{mark(y.annualTotal)}</td>
                  </tr>
                  <tr data-total="average">
                    <th scope="row">AVERAGE</th>
                    <td className="num sem">{mark(y.semester1.value)}</td>
                    <td className="num sem">{mark(y.semester2.value)}</td>
                    <td className="num avg">{mark(y.annualAverage)}</td>
                  </tr>
                  <tr data-total="grade">
                    <th scope="row">RANK</th>
                    <td className="num sem">{semesterRank(y.semester1)}</td>
                    <td className="num sem">{semesterRank(y.semester2)}</td>
                    <td className="num avg">{y.rank?.position ? `${y.rank.position}${y.rank.of ? ` / ${y.rank.of}` : ''}` : '—'}</td>
                  </tr>
                </tbody>
              </table>
              </div>
              <p className="mt-1.5 text-xs text-slate-700">
                {y.complete ? (
                  <>
                    Academic decision: <strong>{decisionLabel(y.outcome, y.promotion)}</strong>
                    {y.supplementaryApplied ? ' (after supplementary examination)' : ''}
                    {` · ${approvalLabel(y.promotion)}`}
                  </>
                ) : y.averageBasis === 'awaiting_previous_school' ? 'No annual average yet: the Semester 1 marks from the previous school are not entered.' : 'The year is not complete: a dash means that the result is not published.'}
              </p>
              {[y.semester1, y.semester2].map((sem, n) => sem.previousSchool && (
                <p key={n} className="mt-0.5 text-xs text-slate-700">
                  Semester {n + 1} was completed at {sem.previousSchool.schoolName || 'the previous school'}: marks, total and rank are as reported by that school. The annual average uses both semesters.
                </p>
              ))}
            </section>
          ))}

          {data.previousSchools.length > 0 && (
            <section className="mt-6 break-inside-avoid">
              <h2 className="mb-1.5 font-bold text-[#0B1843]">Records from previous schools</h2>
              <p className="mb-2 text-xs text-slate-600">Complete years at another school. They are not part of the Mafed Academy averages.</p>
              <PreviousSchools entries={data.previousSchools} />
            </section>
          )}

          <section className="mt-6 break-inside-avoid border-t border-slate-300 pt-3">
            {data.overall.average !== null && (
              <p>Overall average of {data.overall.completedYears} completed {data.overall.completedYears === 1 ? 'year' : 'years'}: <strong>{mark(data.overall.average)}</strong></p>
            )}
            {data.yearsWithoutResults.length > 0 && (
              <p className="text-xs text-slate-600">Enrolled, no published results: {data.yearsWithoutResults.map((y) => `${y.grade} (${yearLabel(y.academicYear)})`).join(', ')}.</p>
            )}
            <p className="mt-1 text-xs text-slate-600">
              Marks are out of 100. A student is promoted with a Mathematics annual average above 50 and an overall annual average above 50.
            </p>
            <SchoolStamp />
            <p className="mt-6 text-center text-[11px] text-slate-500">Working copy of {day(data.generatedAt)}. The official transcript has a document number and a verification code.</p>
          </section>
        </article>
      )}
    </div>
  );
}
