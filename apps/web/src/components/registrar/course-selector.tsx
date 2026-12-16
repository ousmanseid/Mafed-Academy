'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Plus, X } from 'lucide-react';
import type { CurriculumItemDto } from './types';

/**
 * Courses of a student's enrollment, chosen from the grade course catalog only (no typed subject names). The list
 * depends on the academic year, the grade and, for Grades 11 and 12, the stream; it is reset to the whole catalog
 * whenever one of them changes. The server checks the same rules again (COURSE_NOT_IN_CURRICULUM, STREAM_REQUIRED).
 */
export function CourseSelector({
  curricula,
  academicYearId,
  gradeId,
  streamId,
  requiresStream,
  selected,
  onChange,
}: {
  curricula: Array<CurriculumItemDto & { isActive?: boolean }>;
  academicYearId: string;
  gradeId: string;
  streamId: string;
  requiresStream: boolean;
  selected: string[];
  onChange: (subjectIds: string[]) => void;
}) {
  const [pick, setPick] = useState('');
  const catalog = useMemo(() => {
    if (!academicYearId || !gradeId || (requiresStream && !streamId)) return [];
    const seen = new Map<string, { subjectId: string; name: string; code: string }>();
    for (const c of curricula) {
      // Deactivated subjects (school-wide) and deactivated grade offerings are never offered.
      if (c.isActive === false || (c.subject as any)?.isActive === false) continue;
      if (c.academicYearId !== academicYearId || c.gradeId !== gradeId) continue;
      if (requiresStream ? c.streamId && c.streamId !== streamId : c.streamId) continue;
      if (!seen.has(c.subjectId)) seen.set(c.subjectId, { subjectId: c.subjectId, name: c.subject?.name ?? c.subjectId, code: c.subject?.code ?? '' });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [curricula, academicYearId, gradeId, streamId, requiresStream]);

  const catalogKey = catalog.map((c) => c.subjectId).join(',');
  // A new year, grade or stream loads its catalog: every catalog course is selected by default.
  useEffect(() => {
    onChange(catalog.map((c) => c.subjectId));
    setPick('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogKey]);

  const chosen = catalog.filter((c) => selected.includes(c.subjectId));
  const remaining = catalog.filter((c) => !selected.includes(c.subjectId));

  return (
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2" data-testid="course-selector">
      <span className="font-bold text-slate-800 flex items-center gap-1.5">
        <BookOpen className="w-3.5 h-3.5" /> Courses ({chosen.length} of {catalog.length} selected)
      </span>
      {requiresStream && !streamId ? (
        <p className="text-[11px] text-amber-800">Choose the stream (Natural Science or Social Science) to load the grade&apos;s courses.</p>
      ) : catalog.length === 0 ? (
        <p className="text-[11px] text-rose-700">
          No active courses are set for this grade{requiresStream ? ' and stream' : ''} in the selected academic year. Set them in Academic Structure →
          Subjects &amp; Grade Course Catalog.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {chosen.map((c) => (
              <span key={c.subjectId} className="inline-flex items-center gap-1 text-[11px] bg-white border border-slate-300 rounded-full pl-2 pr-1 py-0.5" data-testid="course-chip">
                {c.name}
                <button
                  type="button"
                  onClick={() => onChange(selected.filter((x) => x !== c.subjectId))}
                  className="p-0.5 rounded-full hover:bg-slate-100"
                  aria-label={`Remove ${c.name}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {chosen.length === 0 && <span className="text-[11px] text-rose-700">Select at least one course.</span>}
          </div>
          {remaining.length > 0 && (
            <div className="flex gap-2">
              <select value={pick} onChange={(e) => setPick(e.target.value)} className="flex-1 p-2 rounded-lg border border-slate-300 bg-white text-xs" aria-label="Add a course">
                <option value="">Add a course of this grade…</option>
                {remaining.map((c) => (
                  <option key={c.subjectId} value={c.subjectId}>
                    {c.name}
                    {c.code ? ` (${c.code})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!pick}
                onClick={() => {
                  onChange([...selected, pick]);
                  setPick('');
                }}
                className="px-3 rounded-lg bg-[#0B1843] text-white text-xs font-bold disabled:opacity-50 inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
              <button type="button" onClick={() => onChange(catalog.map((c) => c.subjectId))} className="px-2 text-[11px] underline text-slate-600">
                All
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
