'use client';

import { yearLabel } from '@/lib/display-text';
import React from 'react';
import { Calendar, CalendarDays } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';

const STATUS_LABEL = { CURRENT: 'In session', UPCOMING: 'Upcoming', CONCLUDED: 'Concluded' } as const;

function weeksBetween(start: string, end: string): number | null {
  if (!start || !end) return null;
  const ms = new Date(`${end}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime();
  return ms >= 0 ? Math.ceil((ms / 86_400_000 + 1) / 7) : null;
}

export default function AcademicCalendarPage() {
  const { terms, profile, metrics, loadError, isLoaded } = useAdminStore();
  const yearName = profile.academicYear;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Calendar className="w-4 h-4" />
          <span>Academic Calendar & Terms</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          {yearName ? `Academic Year ${yearLabel(yearName)}` : 'Academic Calendar'}
        </h1>
        <p className="text-xs text-slate-500 mt-1">Terms of the current academic year as configured in the system</p>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{loadError}</div>
      )}

      {isLoaded && terms.length === 0 && !loadError && (
        <Card className="p-5 bg-white border-stitch-border text-xs text-slate-500">
          No terms are configured for the current academic year.
        </Card>
      )}

      {/* Term Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {terms.map((term) => {
          const totalWeeks = weeksBetween(term.startDate, term.endDate);
          const week = term.status === 'CURRENT' ? metrics.currentTermWeek : null;
          return (
            <Card key={term.id} className="p-6 bg-white border-stitch-border">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <span className="text-xs font-bold text-stitch-gold-700">Term {term.sequenceNo}</span>
                  <h3 className="text-base font-bold text-slate-900">{term.name}</h3>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold ${
                    term.status === 'CURRENT'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {STATUS_LABEL[term.status]}
                </span>
              </div>

              <div className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Academic year:</span>
                  <span className="font-bold text-slate-800">{term.academicYear || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Term dates:</span>
                  <span className="font-medium text-slate-700">
                    {term.startDate || '—'} to {term.endDate || '—'}
                    {totalWeeks ? ` (${totalWeeks} weeks)` : ''}
                  </span>
                </div>
                {week && totalWeeks && (
                  <div className="pt-2">
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>Term progress</span>
                      <span>
                        Week {Math.min(week, totalWeeks)} of {totalWeeks}
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-stitch-primary h-full rounded-full"
                        style={{ width: `${Math.min(100, (week / totalWeeks) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Calendar events */}
      <Card className="p-5 bg-white border-stitch-border text-xs text-slate-600 flex items-start gap-2">
        <CalendarDays className="w-4 h-4 text-stitch-gold-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-slate-900">Holidays, exam windows and milestones</p>
          <p className="mt-0.5">
            The system does not yet expose calendar events (holidays, examination periods, staff development days), so
            none are listed here. Term dates above come from the current academic year.
          </p>
        </div>
      </Card>
    </div>
  );
}
