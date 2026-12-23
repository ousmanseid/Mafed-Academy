'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Award, Search, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, expireClientCache } from '@/lib/client-cache';
import { AcademicYearDto, GradeDto, RegistrarStudentRow } from '@/components/registrar/types';
import { StudentRecordsModal } from '@/components/registrar/student-records-modal';

export default function RegistrarTranscriptsPage() {
  const [students, setStudents] = useState<RegistrarStudentRow[]>(() => {
    const snap = getCachedSnapshot<any>('/api/v1/registrar/students');
    return snap?.success && Array.isArray(snap.students) ? snap.students : [];
  });
  const [years, setYears] = useState<AcademicYearDto[]>(() => {
    const snap = getCachedSnapshot<any>('/api/v1/registrar/students');
    return snap?.success && Array.isArray(snap.academicYears) ? snap.academicYears : [];
  });
  const [grades, setGrades] = useState<GradeDto[]>(() => {
    const snap = getCachedSnapshot<any>('/api/v1/registrar/students');
    return snap?.success && Array.isArray(snap.grades) ? snap.grades : [];
  });
  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => {
    const snap = getCachedSnapshot<any>('/api/v1/registrar/students');
    return snap?.success && Array.isArray(snap.students) ? snap.students[0]?.id || '' : '';
  });
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(() => !getCachedSnapshot<any>('/api/v1/registrar/students')?.success);

  const loadData = useCallback(async (silent = false, force = false) => {
    if (!silent && !getCachedSnapshot('/api/v1/registrar/students')) setIsLoading(true);
    try {
      const res = await cachedJsonFetch<any>('/api/v1/registrar/students', { ttlMs: 15_000, force });
      const json = res.ok ? res.data : null;
      if (res.ok && json?.success) {
        const list = json.students || [];
        setStudents(list);
        setYears(json.academicYears || []);
        setGrades(json.grades || []);
        setSelectedStudentId((prev) => prev || list[0]?.id || '');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSync(['registrar', 'results', 'students'], () => {
    expireClientCache('/api/v1/registrar/');
    void loadData(true, true);
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter(
      (s) => !q || s.fullName.toLowerCase().includes(q) || s.studentCode.toLowerCase().includes(q),
    );
  }, [students, search]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Award className="w-4 h-4" />
            <span>Numerical Academic Records &amp; Transcripts · MOD-09</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Official Results Publishing &amp; Numerical Transcripts
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage Semester 1, Semester 2, and Annual Combined numerical totals, percentages, averages, and cohort ranks (no letter grades or GPA).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadData(false, true)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Maintain authoritative numerical semester transcripts and official institutional ranks."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4 p-4 bg-white border-stitch-border space-y-3 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student ID or name..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
            />
          </div>
          <div className="space-y-1.5 max-h-[520px] overflow-y-auto">
            {filtered.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedStudentId(s.id)}
                className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${selectedStudentId === s.id
                    ? 'border-[#0C1840] bg-[#0C1840]/5 ring-1 ring-[#0C1840]'
                    : 'border-slate-200 hover:bg-slate-50'
                  }`}
              >
                <span className="font-mono font-bold text-[#0C1840] block">{s.studentCode}</span>
                <span className="font-bold text-slate-900 block">{s.fullName}</span>
                <span className="text-[11px] text-slate-500">
                  {s.latestEnrollment?.gradeName || 'Unassigned'} · {s.lifecycleStatus}
                </span>
              </button>
            ))}
          </div>
        </Card>

        <div className="lg:col-span-8">
          {selectedStudentId ? (
            <Card className="p-6 bg-white border-stitch-border">
              <StudentRecordsModal
                studentIdOrCode={selectedStudentId}
                years={years}
                grades={grades}
                onSaved={() => loadData(true, true)}
              />
            </Card>
          ) : (
            <Card className="p-8 text-center text-xs text-slate-400">
              Select a student on the left to inspect or update their numerical academic records.
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
