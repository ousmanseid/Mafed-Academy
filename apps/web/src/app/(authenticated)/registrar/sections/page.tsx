'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { toast } from '@/lib/toast';
import { BookOpen, ArrowRightLeft, CheckCircle, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache, expireClientCache } from '@/lib/client-cache';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  StreamDto,
  RegistrarStudentRow,
  extractApiError,
} from '@/components/registrar/types';

export default function RegistrarSectionsPage() {
  const [sections, setSections] = useState<SectionDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.sections || [];
  });
  const [students, setStudents] = useState<RegistrarStudentRow[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.students || [];
  });
  const [years, setYears] = useState<AcademicYearDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.academicYears || [];
  });
  const [grades, setGrades] = useState<GradeDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.grades || [];
  });
  const [streams, setStreams] = useState<StreamDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.streams || [];
  });
  const [selectedSectionId, setSelectedSectionId] = useState('ALL');
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [isLoading, setIsLoading] = useState(
    () => !getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.success,
  );

  const loadData = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) expireClientCache('/api/v1/registrar/enrollments');
      const { ok, data: json } = await cachedJsonFetch<any>('/api/v1/registrar/enrollments', {
        ttlMs: 15_000,
        force,
      });
      if (ok && json?.success) {
        setSections(json.sections || []);
        setStudents(json.students || []);
        setYears(json.academicYears || []);
        setGrades(json.grades || []);
        setStreams(json.streams || []);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSync(['registrar', 'academics', 'students'], () => void loadData(true, true));

  const filteredSections =
    selectedSectionId === 'ALL' ? sections : sections.filter((s) => s.id === selectedSectionId);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId || !targetSectionId) return;
    const res = await fetch('/api/v1/registrar/sections/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ studentId: selectedStudentId, sectionId: targetSectionId }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      invalidateClientCache('/api/v1/registrar/');
      toast.success('Student assigned to the section', { description: 'Capacity was checked live.' });
      setTransferModalOpen(false);
      setSelectedStudentId('');
      setTargetSectionId('');
      await loadData(true, true);
    } else {
      toast.error(extractApiError(json, 'Section assignment failed'));
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <BookOpen className="w-4 h-4" />
            <span>Classroom Capacity &amp; Section Governance · WF-02</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Section Allocations &amp; Classroom Capacity
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Live database section occupancies and student section reassignments
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData(false, true)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button
            onClick={() => setTransferModalOpen(true)}
            className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5"
          >
            <ArrowRightLeft className="w-4 h-4" /> Assign / Transfer Student Section
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Live class section balancing across years, grades, and streams."
      />

      <div className="flex items-center gap-2 text-xs">
        <span className="font-bold text-slate-700">Filter Section:</span>
        <select
          value={selectedSectionId}
          onChange={(e) => setSelectedSectionId(e.target.value)}
          className="p-2 rounded-lg border border-slate-300 bg-white"
        >
          <option value="ALL">All Sections ({sections.length})</option>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} — {s.grade?.name} ({s.occupied}/{s.capacity})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {filteredSections.map((sec) => {
          const pct = sec.capacity > 0 ? Math.min(100, Math.round((sec.occupied / sec.capacity) * 100)) : 0;
          return (
            <Card key={sec.id} className="p-5 bg-white border-slate-200 space-y-3 text-xs">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{sec.name}</h3>
                  <span className="text-slate-500">
                    {sec.grade?.name} {sec.stream ? `· ${sec.stream.name}` : ''} · {sec.academicYear?.code}
                  </span>
                </div>
                <span className="font-mono font-bold text-[#0B1843]">
                  {sec.occupied}/{sec.capacity}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-[#0B1843]" style={{ width: `${pct}%` }} />
              </div>
            </Card>
          );
        })}
      </div>

      {transferModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAssign}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200 text-xs"
          >
            <h3 className="text-base font-bold text-slate-900">Assign / Transfer Student Section</h3>
            <div>
              <label className="font-bold block mb-1">Student</label>
              <select
                required
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full p-2 rounded border border-slate-300 bg-white"
              >
                <option value="">-- Select Student --</option>
                {students
                  .filter((s) => s.lifecycleStatus !== 'Withdrawn')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.studentCode} — {s.fullName} ({s.latestEnrollment?.sectionName || 'No Section'})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Target Section</label>
              <select
                required
                value={targetSectionId}
                onChange={(e) => setTargetSectionId(e.target.value)}
                className="w-full p-2 rounded border border-slate-300 bg-white"
              >
                <option value="">-- Select Target Section --</option>
                {sections
                  .filter((s) => {
                    const selected = students.find((st) => st.id === selectedStudentId);
                    if (!selected?.latestEnrollment?.gradeId) return true;
                    const sameGrade = s.grade?.id ? s.grade.id === selected.latestEnrollment.gradeId : true;
                    const sameYear =
                      !selected.latestEnrollment.academicYearId || !s.academicYearId
                        ? true
                        : s.academicYearId === selected.latestEnrollment.academicYearId;
                    return sameGrade && sameYear;
                  })
                  .map((s) => (
                    <option key={s.id} value={s.id} disabled={s.occupied >= s.capacity}>
                      {s.name} — {s.grade?.name} ({s.occupied}/{s.capacity})
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setTransferModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-[#0B1843] text-white font-bold">
                Assign Section
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
