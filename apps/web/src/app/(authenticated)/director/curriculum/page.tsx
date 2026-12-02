'use client';

import React, { useState, useEffect } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import { BookOpen, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function DirectorCurriculumPage() {
  const { curriculum, loading, error, updateAcademicPolicies } = useDirectorStore();
  const [passingScore, setPassingScore] = useState(50);
  const [absenceWarn, setAbsenceWarn] = useState(15);
  const [absenceCritical, setAbsenceCritical] = useState(20);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setPassingScore(curriculum.policies.passingScorePercentage);
    setAbsenceWarn(curriculum.policies.absenceWarningPercent);
    setAbsenceCritical(curriculum.policies.absenceCriticalPercent);
  }, [curriculum.policies]);

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await updateAcademicPolicies({
        passingScorePercentage: Number(passingScore),
        absenceWarningPercent: Number(absenceWarn),
        absenceCriticalPercent: Number(absenceCritical),
      });
      setFeedback('Institutional academic threshold policy updated in system_config.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save policy.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
          Academic Standards &amp; Thresholds · BR-034 / D-41
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Academic Policies &amp; Curriculum Standards
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Configure institutional passing percentages, attendance intervention alerts, and audit approved grade curricula.
        </p>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      <Card className="p-6 bg-white border-slate-200 shadow-sm">
        <h2 className="text-sm font-bold text-slate-900 mb-4">Institutional Academic Threshold Configuration</h2>
        <form onSubmit={handleSavePolicies} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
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
          <Button type="submit" disabled={saving} className="bg-[#0C3B2E] text-white h-10 text-xs font-bold cursor-pointer">
            {saving ? 'Updating...' : 'Save Policy Thresholds'}
          </Button>
        </form>
      </Card>

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && curriculum.curricula.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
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
              {curriculum.curricula.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5 font-bold text-slate-900 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#0C3B2E]" />
                    <span>{c.subjectCode} · {c.subjectName}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-600">{c.departmentName}</td>
                  <td className="py-3 px-4 text-slate-700">{c.gradeName} ({c.streamName})</td>
                  <td className="py-3 px-4 font-mono">{c.weeklyPeriods}</td>
                  <td className="py-3 px-5 font-mono font-bold text-[#0C3B2E]">{c.passingMark}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
