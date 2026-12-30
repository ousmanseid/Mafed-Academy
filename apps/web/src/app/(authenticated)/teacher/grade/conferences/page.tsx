'use client';

import React, { useState, useEffect } from 'react';
import { readable } from '@/lib/display-text';
import Link from '@/components/ui/link';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { HeartHandshake, Plus, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { FilterBar, inDateRange, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';
import { confirmDialog } from '@/components/ui/confirm-dialog';

export default function TeacherGradeConferencesPage() {
  const { conferencesState, loading, error, scheduleConference, updateConferenceStatus } = useGradeHeadStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [studentId, setStudentId] = useState('');
  const [proposedSlot, setProposedSlot] = useState(() => {
    const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    d.setHours(10, 0, 0, 0);
    // The field shows local time, so the default must be local too.
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });

  useEffect(() => {
    if (!studentId && conferencesState.students.length > 0) {
      setStudentId(conferencesState.students[0]!.studentId);
    }
  }, [conferencesState.students, studentId]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !proposedSlot) return;
    setSubmitting(true);
    try {
      const saved: any = await scheduleConference({ studentId, proposedSlot: new Date(proposedSlot).toISOString() });
      const invited = (saved?.data ?? saved)?.guardiansInvited;
      toast.success(
        invited === 0
          ? 'Conference scheduled. No verified guardian can be told: please contact the family yourself.'
          : 'Conference scheduled. The guardian will be told.',
      );
      setIsAdding(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to schedule conference.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatus = async (id: string, status: 'Accepted' | 'Declined' | 'Completed') => {
    if (submitting) return;
    if (
      status === 'Declined' &&
      !(await confirmDialog({ title: 'Cancel this meeting?', message: 'Verified guardians will be told that it is cancelled.', confirmLabel: 'Cancel the meeting', cancelLabel: 'Keep it' }))
    )
      return;
    setSubmitting(true);
    try {
      await updateConferenceStatus(id, status);
      toast.success(status === 'Declined' ? 'Conference cancelled.' : `Conference marked ${status}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update conference.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '', from: '', to: '' });
  const { conferences } = conferencesState;
  const visible = conferences.filter(
    (c) =>
      matchesSearch(filters.applied.search, c.studentName, c.studentCode, c.guardianName) &&
      (!filters.applied.status || c.status === filters.applied.status) &&
      inDateRange(c.proposedSlot, filters.applied.from, filters.applied.to),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link href="/teacher/grade" className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2">
            <ArrowLeft className="w-3.5 h-3.5" /> Grade Overview
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
            Parent conferences
          </h1>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#8A5F38]" />
          {isAdding ? 'Cancel' : 'Schedule Conference'}
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isAdding && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleSchedule} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Student</label>
              <select
                aria-label="Student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {conferencesState.students.map((s) => (
                  <option key={s.studentId} value={s.studentId}>
                    {s.studentName} ({s.studentCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Proposed Date &amp; Time</label>
              <Input aria-label="Proposed Date &amp; Time" type="datetime-local" value={proposedSlot} onChange={(e) => setProposedSlot(e.target.value)} required />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={submitting || !studentId} className="w-full h-10 bg-[#0B1843] text-white text-xs font-bold cursor-pointer">
                {submitting ? 'Scheduling...' : 'Confirm Meeting Slot'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {conferences.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Student or guardian' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(conferences, (r) => r.status, readable) },
            { id: 'from', type: 'date', label: 'From' },
            { id: 'to', type: 'date', label: 'To' },
          ]}
        />
      )}

      {loading && conferencesState.conferences.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading parent conferences...</span>
        </Card>
      ) : conferencesState.conferences.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No parent conferences yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map((conf) => (
            <Card key={conf.id} className="p-5 bg-white border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <HeartHandshake className="w-4 h-4 text-[#0B1843]" />
                  <h2 className="text-base font-bold text-slate-900">
                    {conf.studentName} ({conf.studentCode})
                  </h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                    {readable(conf.status)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Guardian: <strong>{conf.guardianName ?? 'No verified guardian'}</strong> · Time: {new Date(conf.proposedSlot).toLocaleString()}
                </p>
              </div>

              {conf.status !== 'Completed' && conf.status !== 'Declined' && (
                <div className="flex gap-2 shrink-0">
                  {conf.status === 'Pending' && (
                    <Button size="sm" variant="outline" disabled={submitting} onClick={() => handleStatus(conf.id, 'Accepted')} className="text-xs font-bold cursor-pointer">
                      Accept
                    </Button>
                  )}
                  <Button size="sm" variant="outline" disabled={submitting} onClick={() => handleStatus(conf.id, 'Declined')} className="text-xs font-bold cursor-pointer">
                    Cancel meeting
                  </Button>
                  <Button size="sm" disabled={submitting} onClick={() => handleStatus(conf.id, 'Completed')} className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer">
                    Mark Completed
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
