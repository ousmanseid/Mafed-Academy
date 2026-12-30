'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from '@/components/ui/link';
import { Printer } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FilterBar, useFilters } from '@/components/ui/filter-bar';
import { Pager } from '@/components/academics/result-register';
import { DecisionBadge, decisionLabel } from '@/components/academics/outcome-badge';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { getCachedSnapshot, showThenRefresh } from '@/lib/client-cache';
import type { AcademicYearDto, GradeDto, RosterStudentRow } from '@/components/registrar/types';
import { StudentRecordsModal } from '@/components/registrar/student-records-modal';

const API = '/api/v1/registrar/students?view=roster';
const FIRST = `${API}&page=1&pageSize=25`;

interface Data { success: boolean; students: RosterStudentRow[]; total: number; page: number; pageSize: number; academicYears: AcademicYearDto[]; grades: GradeDto[] }

/** Find a student, keep their academic records and print their transcript. */
export default function RegistrarTranscriptsPage() {
  const [page, setPage] = useState(1);
  const filters = useFilters({ search: '', year: '', grade: '', outcome: '' }, () => setPage(1));
  const f = filters.applied;
  const [data, setData] = useState<Data | null>(() => getCachedSnapshot<Data>(FIRST) ?? null);
  const [chosen, setChosen] = useState<RosterStudentRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const url = useMemo(() => {
    const extra = Object.entries({ q: f.search.trim(), academicYearId: f.year, gradeId: f.grade, outcome: f.outcome })
      .filter(([, v]) => v).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('');
    return `${API}&page=${page}&pageSize=25${extra}`;
  }, [f, page]);

  const load = useCallback(async (force = false) => {
    const mine = ++seq.current;
    const res = await showThenRefresh<Data>(url, (json) => { if (mine === seq.current && json?.success) setData(json); }, { ttlMs: 15_000, force });
    if (mine === seq.current) setError(res.ok ? null : res.error || 'The student list could not be loaded.');
  }, [url]);
  useEffect(() => { void load(); }, [load]);
  useRealtimeSync(['registrar', 'results', 'students'], () => void load(true));

  const current = chosen ?? data?.students[0] ?? null;

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Transcripts and academic records</h1>
        <p className="text-sm text-slate-500 mt-1">Choose a student to see their records or print their official transcript.</p>
      </div>
      <FilterBar
        filters={filters}
        resultCount={data?.total}
        fields={[
          { id: 'search', type: 'search', label: 'Search', placeholder: 'Name or student ID' },
          { id: 'year', type: 'select', label: 'Academic year', options: (data?.academicYears ?? []).map((y) => ({ value: y.id, label: y.name })) },
          { id: 'grade', type: 'select', label: 'Grade', options: (data?.grades ?? []).map((g) => ({ value: g.id, label: g.name })) },
          { id: 'outcome', type: 'select', label: 'Academic decision', options: ['Pass', 'Fail', 'Pending'].map((v) => ({ value: v, label: decisionLabel(v) })) },
        ]}
      />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-4 bg-white border-slate-200 self-start">
          <ul className="max-h-[620px] divide-y divide-slate-100 overflow-y-auto">
            {data?.students.length === 0 && <li className="p-8 text-center text-sm text-slate-500">No student matches these filters.</li>}
            {!data && !error && <li className="p-8 text-center text-sm text-slate-500">Loading students…</li>}
            {data?.students.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={current?.id === s.id}
                  onClick={() => setChosen(s)}
                  className={`flex w-full items-center justify-between gap-2 px-4 py-3 text-left ${current?.id === s.id ? 'bg-[#0B1843]/5' : 'hover:bg-slate-50'}`}
                >
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">{s.fullName}</span>
                    <span className="block text-xs text-slate-500">{s.studentCode} · {(s.rosterEnrollment ?? s.latestEnrollment)?.gradeName ?? 'No class'}</span>
                  </span>
                  <DecisionBadge outcome={s.resultOutcome} progression={s.progressionStatus} />
                </button>
              </li>
            ))}
          </ul>
          {data && data.total > 0 && (
            <div className="border-t border-slate-200 px-4 py-3">
              <Pager page={data.page} pages={Math.max(1, Math.ceil(data.total / data.pageSize))} total={data.total} pageSize={data.pageSize} onPage={(p) => { setChosen(null); setPage(p); }} />
            </div>
          )}
        </Card>

        <div className="lg:col-span-8 space-y-4">
          {current && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900">{current.fullName}</h2>
                <Link href={`/registrar/transcripts/${current.id}`}>
                  <Button className="bg-[#0B1843] text-white text-sm"><Printer className="mr-2 h-4 w-4" /> Print transcript</Button>
                </Link>
              </div>
              <Card className="p-6 bg-white border-slate-200">
                <StudentRecordsModal key={current.id} studentIdOrCode={current.id} years={data?.academicYears ?? []} grades={data?.grades ?? []} onSaved={() => load(true)} />
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
