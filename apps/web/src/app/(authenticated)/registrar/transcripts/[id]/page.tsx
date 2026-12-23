'use client';

import { yearLabel } from '@/lib/display-text';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SCHOOL_EMAIL } from '@/lib/school-contact';
import { showThenRefresh } from '@/lib/client-cache';
import type { HistoryEntry } from '@/components/academics/academic-record-views';

interface TranscriptYear {
  enrollmentId: string;
  academicYear: string;
  grade: string;
  section: string | null;
  subjects: Array<{ name: string; code: string; semester1: number | null; semester2: number | null; final: number | null }>;
  complete: boolean;
  semester1Average: number | null;
  semester2Average: number | null;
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
const PROMOTION: Record<string, string> = { Promoted: 'Promoted to the next grade', Repeating: 'Repeats the grade', Graduated: 'Graduated' };
const cell = 'border border-slate-300 px-2 py-1.5';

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
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-100 text-left">
                  <th className={cell}>Subject</th>
                  <th className={`${cell} w-28 text-right`}>First Semester</th>
                  <th className={`${cell} w-28 text-right`}>Second Semester</th>
                  <th className={`${cell} w-28 text-right`}>Year</th>
                </tr>
              </thead>
              <tbody>
                {e.subjects.map((s) => (
                  <tr key={s.subjectName}>
                    <td className={cell}>{s.subjectName}</td>
                    <td className={`${cell} text-right tabular-nums`}>{scaled(s.semester1, s.maxMarks)}</td>
                    <td className={`${cell} text-right tabular-nums`}>{scaled(s.semester2, s.maxMarks)}</td>
                    <td className={`${cell} text-right tabular-nums`}>{scaled(s.yearlyAverage ?? s.score, s.maxMarks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  );
}

/** The official transcript: published results only, laid out for A4. */
export default function TranscriptPage({ params }: { params: { id: string } }) {
  const [data, setData] = useState<Transcript | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        <Button disabled={!data || data.years.length + data.previousSchools.length === 0 || Boolean(error)} onClick={() => window.print()} className="bg-[#0B1843] text-white text-sm">
          <Printer className="mr-2 h-4 w-4" /> Print transcript
        </Button>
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
            <h1 className="text-right text-lg font-bold">Official<br />Academic Transcript</h1>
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
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-left">
                    <th className={cell}>Subject</th>
                    <th className={`${cell} w-28 text-right`}>First Semester</th>
                    <th className={`${cell} w-28 text-right`}>Second Semester</th>
                    <th className={`${cell} w-28 text-right`}>Final mark</th>
                  </tr>
                </thead>
                <tbody>
                  {y.subjects.map((s) => (
                    <tr key={s.name + s.code}>
                      <td className={cell}>{s.name}</td>
                      <td className={`${cell} text-right tabular-nums`}>{mark(s.semester1)}</td>
                      <td className={`${cell} text-right tabular-nums`}>{mark(s.semester2)}</td>
                      <td className={`${cell} text-right font-semibold tabular-nums`}>{mark(s.final)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-semibold">
                    <td className={cell}>Average</td>
                    <td className={`${cell} text-right tabular-nums`}>{mark(y.semester1Average)}</td>
                    <td className={`${cell} text-right tabular-nums`}>{mark(y.semester2Average)}</td>
                    <td className={`${cell} text-right tabular-nums`}>{mark(y.annualAverage)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-1.5 text-xs text-slate-700">
                {y.complete ? (
                  <>
                    Total {mark(y.annualTotal)} of {y.annualMaximum}
                    {y.rank?.position ? ` · Rank ${y.rank.position}${y.rank.of ? ` of ${y.rank.of}` : ''}` : ''}
                    {' · '}Result: <strong>{y.outcome === 'Pass' ? 'Pass' : y.outcome === 'Fail' ? 'Fail' : 'Not decided yet'}</strong>
                    {y.supplementaryApplied ? ' (after supplementary examination)' : ''}
                    {PROMOTION[y.promotion] ? ` · ${PROMOTION[y.promotion]}` : ''}
                  </>
                ) : 'The year is not complete: a dash means that the result is not published.'}
              </p>
            </section>
          ))}

          {data.previousSchools.length > 0 && (
            <section className="mt-6 break-inside-avoid">
              <h2 className="mb-1.5 font-bold text-[#0B1843]">Records from previous schools</h2>
              <p className="mb-2 text-xs text-slate-600">Earned at another school. They are not part of the Mafed Academy averages.</p>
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
              Marks are out of 100. A year is passed with at least {mark(data.passMark)} in English, in Mathematics and as the overall average.
            </p>
            <div className="mt-12 grid grid-cols-3 gap-8 text-center text-xs text-slate-600">
              {['Registrar', 'Signature and school stamp', 'Date'].map((label) => <div key={label} className="border-t border-slate-400 pt-1">{label}</div>)}
            </div>
            <p className="mt-6 text-center text-[11px] text-slate-500">Issued on {day(data.generatedAt)} · Valid only with the Registrar&apos;s signature and the school stamp.</p>
          </section>
        </article>
      )}
    </div>
  );
}
