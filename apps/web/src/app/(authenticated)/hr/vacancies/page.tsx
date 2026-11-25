'use client';

import React, { useState } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Briefcase,
  Plus,
  Building,
  Calendar,
  Users,
  CheckCircle2,
  Lock,
  Search,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrVacanciesPage() {
  const { vacancies, publishVacancy, closeVacancy } = useHrStore();
  const [isPublishing, setIsPublishing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New vacancy form state
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Natural Sciences Directorate');
  const [openPositions, setOpenPositions] = useState(1);
  const [qualification, setQualification] = useState('');
  const [deadline, setDeadline] = useState('2026-12-31');

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !qualification.trim()) return;

    const created = publishVacancy({
      title,
      department,
      openPositions: Number(openPositions),
      qualificationRequired: qualification,
      deadlineDate: deadline,
    });

    setFeedback(`New recruitment vacancy ${created.vacancyCode} recorded locally (not connected to a live service).`);
    setIsPublishing(false);
    setTitle('');
    setQualification('');
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleToggleClose = (vacId: string) => {
    closeVacancy(vacId);
    setFeedback(`Vacancy ${vacId} closed. Applicant pipeline locked.`);
    setTimeout(() => setFeedback(null), 3000);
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
            Academic & Administrative Job Vacancies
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
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="Natural Sciences Directorate">Natural Sciences</option>
                  <option value="Mathematics & Computer Studies">Mathematics & Computer Studies</option>
                  <option value="Languages & Social Humanities">Languages & Social Humanities</option>
                  <option value="Primary & Foundation Learning">Primary Foundation</option>
                  <option value="Secondary Directorate">Secondary Directorate</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Open Positions</label>
                <Input
                  type="number"
                  min={1}
                  max={10}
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
                Required Academic Qualifications & Experience
              </label>
              <textarea
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                rows={3}
                placeholder="Specify degree prerequisites, MoE licensing, and Cambridge CIE accreditations..."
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
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl"
              >
                Publish Job Vacancy
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Vacancies Grid */}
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
                      vac.status === 'Open'
                        ? 'bg-emerald-50 text-emerald-800'
                        : vac.status === 'Shortlisting'
                        ? 'bg-blue-50 text-blue-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {vac.status.toUpperCase()}
                  </span>
                  <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                    {vac.openPositions} {vac.openPositions === 1 ? 'Position' : 'Positions'}
                  </span>
                </div>
                <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                  {vac.title}
                </h3>
              </div>

              {vac.status !== 'Closed' && (
                <Button
                  onClick={() => handleToggleClose(vac.id)}
                  variant="outline"
                  className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold rounded-xl px-3 py-1.5"
                >
                  Close Vacancy
                </Button>
              )}
            </div>

            <p className="text-xs text-slate-600 bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
              <strong>Prerequisites:</strong> {vac.qualificationRequired}
            </p>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
              <div className="flex items-center gap-4">
                <span>Department: <strong>{vac.department}</strong></span>
                <span>Deadline: {vac.deadlineDate}</span>
              </div>
              <div className="font-semibold text-emerald-800">
                {vac.applicantsCount} Candidate Applications Received
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
