'use client';

import React, { useState, useEffect } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Plus,
  Building,
  Calendar,
  Users,
  CheckCircle2,
  Lock,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrVacanciesPage() {
  const { vacancies, departments, loading, error, publishVacancy, closeVacancy } = useHrStore();
  const [isPublishing, setIsPublishing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [openPositions, setOpenPositions] = useState(1);
  const [qualification, setQualification] = useState('');
  const [deadline, setDeadline] = useState('2026-12-31');

  useEffect(() => {
    if (!departmentId && departments.length > 0) {
      setDepartmentId(departments[0]!.id);
    }
  }, [departments, departmentId]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !qualification.trim()) return;

    setSubmitting(true);
    setFormError(null);
    try {
      const created = await publishVacancy({
        title,
        departmentId,
        openPositions: Number(openPositions),
        qualificationRequired: qualification,
        deadlineDate: deadline,
      });

      setFeedback(`Vacancy ${created.vacancyCode || created.title} published to PostgreSQL.`);
      setIsPublishing(false);
      setTitle('');
      setQualification('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to publish job vacancy.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleClose = async (vacId: string) => {
    setFormError(null);
    try {
      await closeVacancy(vacId);
      setFeedback('Vacancy closed and applicant intake locked.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to close vacancy.');
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Recruitment Operations · MOD-07 / WF-05
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Academic &amp; Administrative Job Vacancies
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authoritative faculty requisitions, headcount demands, and public recruitment announcements.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={() => setIsPublishing((prev) => !prev)}
            className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4 text-[#D99B26]" />
            <span>{isPublishing ? 'Cancel Requisition' : 'Create Job Vacancy'}</span>
          </Button>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      {/* New Vacancy Form */}
      {isPublishing && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-lg space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-serif font-black text-slate-900">
              Publish New Vacancy Requisition (WF-05)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Specify approved teaching headcount demand, qualification standards, and submission deadline.
            </p>
          </div>

          <form onSubmit={handlePublish} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Vacancy Title</label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Senior Cambridge IGCSE Biology Lecturer"
                required
                className="rounded-xl text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Target Department</label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Open Positions</label>
                <Input
                  type="number"
                  min={1}
                  max={25}
                  value={openPositions}
                  onChange={(e) => setOpenPositions(Number(e.target.value))}
                  required
                  className="rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Application Deadline</label>
                <Input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  required
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Required Academic Qualifications &amp; Experience
              </label>
              <textarea
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                rows={3}
                placeholder="Specify degree prerequisites, MoE licensing, and curriculum accreditations..."
                required
                className="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-hidden"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsPublishing(false)}
                className="rounded-xl text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl"
              >
                {submitting ? 'Publishing...' : 'Publish Job Vacancy'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Vacancies Grid */}
      {loading ? (
        <div className="py-12 flex justify-center text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : vacancies.length === 0 ? (
        <Card className="p-8 bg-white border border-slate-200/80 rounded-3xl text-center text-xs text-slate-500">
          No job vacancies posted yet. Use Create Job Vacancy to publish an opening.
        </Card>
      ) : (
        <div className="space-y-4">
          {vacancies.map((vac) => (
            <Card
              key={vac.id}
              className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                      {vac.vacancyCode}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        vac.status === 'Closed'
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {vac.status}
                    </span>
                  </div>
                  <h3 className="text-base font-serif font-bold text-slate-900 mt-1">{vac.title}</h3>
                  <p className="text-xs text-slate-600">{vac.qualificationRequired}</p>
                </div>

                {vac.status !== 'Closed' && (
                  <Button
                    variant="outline"
                    onClick={() => void handleToggleClose(vac.id)}
                    className="text-xs font-bold rounded-xl border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Close Vacancy</span>
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-500 pt-2 border-t border-slate-100">
                <span className="flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5 text-slate-400" />
                  {vac.department}
                </span>
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  {vac.openPositions} Positions · {vac.applicantsCount} Applicants
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Closes: {vac.deadlineDate}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
