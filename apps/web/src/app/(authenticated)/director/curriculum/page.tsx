'use client';

import React, { useState, useEffect } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import { BookOpen, AlertTriangle, Loader2 } from 'lucide-react';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';

export default function DirectorCurriculumPage() {
  const { curriculum, loading, error, updateAcademicPolicies } = useDirectorStore();
  const [passingScore, setPassingScore] = useState(50);
  const [absenceWarn, setAbsenceWarn] = useState(15);
  const [absenceCritical, setAbsenceCritical] = useState(20);
  const [suppConfigured, setSuppConfigured] = useState(false);
  const [suppPassingMark, setSuppPassingMark] = useState(50);
  const [suppMaxAttempts, setSuppMaxAttempts] = useState(1);
  const [suppMaxFailedSubjects, setSuppMaxFailedSubjects] = useState(3);
  const [suppScoreRule, setSuppScoreRule] = useState<'REPLACE_ANNUAL' | 'AVERAGE_WITH_ORIGINAL'>(
    'REPLACE_ANNUAL',
  );
  const [suppNotes, setSuppNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPassingScore(curriculum.policies.passingScorePercentage);
    setAbsenceWarn(curriculum.policies.absenceWarningPercent);
    setAbsenceCritical(curriculum.policies.absenceCriticalPercent);
    if (curriculum.policies.supplementaryPolicy) {
      setSuppConfigured(Boolean(curriculum.policies.supplementaryPolicy.configured));
      setSuppPassingMark(curriculum.policies.supplementaryPolicy.passingMark ?? 50);
      setSuppMaxAttempts(curriculum.policies.supplementaryPolicy.maxAttempts ?? 1);
      setSuppMaxFailedSubjects(curriculum.policies.supplementaryPolicy.maxFailedSubjectsAllowed ?? 3);
      setSuppScoreRule(curriculum.policies.supplementaryPolicy.scoreCalculationRule ?? 'REPLACE_ANNUAL');
      setSuppNotes(curriculum.policies.supplementaryPolicy.notes ?? '');
    }
  }, [curriculum.policies]);

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateAcademicPolicies({
        passingScorePercentage: Number(passingScore),
        absenceWarningPercent: Number(absenceWarn),
        absenceCriticalPercent: Number(absenceCritical),
        supplementaryPolicy: {
          configured: suppConfigured,
          passingMark: Number(suppPassingMark),
          maxAttempts: Number(suppMaxAttempts),
          maxFailedSubjectsAllowed: Number(suppMaxFailedSubjects),
          scoreCalculationRule: suppScoreRule,
          notes: suppNotes.trim(),
        },
      });
      toast.success('Institutional academic and supplementary policies updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save policy.');
    } finally {
      setSaving(false);
    }
  };

  const filters = useFilters({ search: '', grade: '', stream: '', department: '', year: '' });
  const { search, grade, stream, department, year } = filters.applied;
  const { curricula } = curriculum;
  const visible = curricula.filter(
    (c) =>
      matchesSearch(search, c.subjectCode, c.subjectName) &&
      (!grade || c.gradeName === grade) &&
      (!stream || c.streamName === stream) &&
      (!department || c.departmentName === department) &&
      (!year || c.academicYearName === year),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          Academic Standards &amp; Thresholds
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Academic Policies &amp; Curriculum Standards
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Configure institutional passing percentages, supplementary examination governance, and attendance intervention alerts.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card className="p-6 bg-white border-slate-200 shadow-sm">
        <h2 className="text-sm font-bold text-slate-900 mb-4">Institutional Academic Threshold &amp; Supplementary Governance</h2>
        <form onSubmit={handleSavePolicies} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Passing Score (%)</label>
              <Input type="number" min={1} max={100} value={passingScore} onChange={(e) => setPassingScore(Number(e.target.value))} />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Absence Warning (%)</label>
              <Input type="number" min={1} max={100} value={absenceWarn} onChange={(e) => setAbsenceWarn(Number(e.target.value))} />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Absence Critical (%)</label>
              <Input type="number" min={1} max={100} value={absenceCritical} onChange={(e) => setAbsenceCritical(Number(e.target.value))} />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold text-[#0B1843] uppercase tracking-wide">
                  Supplementary Examination Policy (Grades 9–12 Progression)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Final supplementary pass/fail decisions remain blocked in Registrar progression until this institutional policy is explicitly authorized.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={suppConfigured}
                  onChange={(e) => setSuppConfigured(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Authorize Supplementary Policy</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Supplementary Pass Mark (%)</label>
                <Input type="number" min={1} max={100} value={suppPassingMark} onChange={(e) => setSuppPassingMark(Number(e.target.value))} />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Max Attempts / Subject</label>
                <Input type="number" min={1} max={3} value={suppMaxAttempts} onChange={(e) => setSuppMaxAttempts(Number(e.target.value))} />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Max Failed Subjects Allowed</label>
                <Input type="number" min={1} max={12} value={suppMaxFailedSubjects} onChange={(e) => setSuppMaxFailedSubjects(Number(e.target.value))} />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Score Recalculation Rule</label>
                <select
                  aria-label="Score Recalculation Rule"
                  value={suppScoreRule}
                  onChange={(e) => setSuppScoreRule(e.target.value as any)}
                  className="w-full h-10 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
                >
                  <option value="REPLACE_ANNUAL">Replace Annual Average with Supplementary Result</option>
                  <option value="AVERAGE_WITH_ORIGINAL">Average with Original Annual Score</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-4 items-end">
              <div className="flex-1 w-full">
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Policy Directive Notes</label>
                <Input
                  value={suppNotes}
                  onChange={(e) => setSuppNotes(e.target.value)}
                  placeholder="Optional reference to Ministry / Academic Council supplementary examination rule..."
                />
              </div>
              <Button type="submit" disabled={saving} className="bg-[#0B1843] text-white h-10 text-xs font-bold cursor-pointer shrink-0">
                {saving ? 'Updating...' : 'Save Policy Thresholds'}
              </Button>
            </div>
          </div>
        </form>
      </Card>

      {curricula.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Subject name or code' },
            { id: 'grade', type: 'select', label: 'Grade', allLabel: 'All grades', options: optionsFrom(curricula, (c) => c.gradeName) },
            { id: 'stream', type: 'select', label: 'Stream', allLabel: 'All streams', options: optionsFrom(curricula, (c) => c.streamName) },
            { id: 'department', type: 'select', label: 'Department', allLabel: 'All departments', options: optionsFrom(curricula, (c) => c.departmentName) },
            { id: 'year', type: 'select', label: 'Academic year', allLabel: 'All years', options: optionsFrom(curricula, (c) => c.academicYearName) },
          ]}
        />
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && curriculum.curricula.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading approved curriculum offerings...</span>
          </div>
        ) : curriculum.curricula.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No curriculum offerings configured yet.</div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Subject</th>
                <th className="py-3.5 px-4">Department</th>
                <th className="py-3.5 px-4">Grade &amp; Stream</th>
                <th className="py-3.5 px-4">Weekly Periods</th>
                <th className="py-3.5 px-5">Passing Mark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visible.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5 font-bold text-slate-900 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#0B1843]" />
                    <span>{c.subjectCode} · {c.subjectName}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-600">{c.departmentName}</td>
                  <td className="py-3 px-4 text-slate-700">{c.gradeName} ({c.streamName})</td>
                  <td className="py-3 px-4 font-mono">{c.weeklyPeriods}</td>
                  <td className="py-3 px-5 font-mono font-bold text-[#0B1843]">{c.passingMark}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
