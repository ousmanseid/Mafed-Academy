'use client';

import React, { useState } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  UserCheck,
  Search,
  Filter,
  Award,
  GraduationCap,
  Calendar,
  Send,
  CheckCircle2,
  AlertTriangle,
  Building,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrCandidatesPage() {
  const { candidates, submitCandidateToDirector } = useHrStore();
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmitToDirector = (candidateId: string) => {
    submitCandidateToDirector(candidateId);
    setFeedback(`Candidate ${candidateId} recorded locally as submitted to the School Director (not connected to a live service).`);
    setTimeout(() => setFeedback(null), 3500);
  };

  const filteredCandidates = candidates.filter(
    (c) =>
      c.candidateName.toLowerCase().includes(search.toLowerCase()) ||
      c.applicationCode.toLowerCase().includes(search.toLowerCase()) ||
      c.vacancyTitle.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Recruitment Pipeline · WF-05 / UC-17
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Candidate Screening & Interview Evaluations
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Track applicant credentials, pedagogical panel interview scores, and forward selected candidates to the Director.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Statutory Hiring Boundary Banner (BR-021) */}
      <Card className="p-5 bg-gradient-to-r from-emerald-50 to-amber-50/60 border border-emerald-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-[#0C3B2E]">
          <Award className="w-4 h-4 text-emerald-700" />
          <span>Statutory Rule BR-021: Final Teacher Hiring Authority</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Per institutional regulation BR-021 and operational use case UC-40, the HR Officer coordinates
          recruitment screening and interview evaluation panels. However, issuing a final hiring offer requires
          formal sign-off and approval by the <strong>School Director (ACT-03)</strong>.
        </p>
      </Card>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search candidates by name, application reference, or vacancy..."
          className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
        />
      </div>

      {/* Candidates Pipeline Cards */}
      <div className="space-y-4">
        {filteredCandidates.map((candidate) => (
          <Card
            key={candidate.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                    {candidate.applicationCode}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      candidate.status === 'SelectedForDirector'
                        ? 'bg-blue-50 text-blue-800 border border-blue-200'
                        : candidate.status === 'Hired'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : candidate.status === 'Rejected'
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {candidate.status}
                  </span>
                  <span className="text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    Applied: {candidate.submittedAt}
                  </span>
                </div>
                <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                  {candidate.candidateName}
                </h3>
                <span className="text-xs text-slate-600 block">
                  Requisition: <strong>{candidate.vacancyTitle}</strong> ({candidate.vacancyCode})
                </span>
              </div>

              {candidate.status === 'Interviewed' && (
                <Button
                  onClick={() => handleSubmitToDirector(candidate.id)}
                  className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl px-4 py-2 flex items-center gap-2 cursor-pointer shadow-xs"
                >
                  <Send className="w-3.5 h-3.5 text-[#D99B26]" />
                  <span>Submit to Director for Hiring Approval</span>
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-700">
              <div>
                <span className="text-[10px] text-slate-400 block">Degree / Credentials:</span>
                <span className="font-semibold text-slate-900">{candidate.degree}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Pedagogical Experience:</span>
                <span className="font-semibold text-slate-900">{candidate.yearsExperience} Years</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Interview Score:</span>
                <span className="font-bold text-[#0C3B2E]">
                  {candidate.interviewScore !== undefined ? `${candidate.interviewScore} / 100` : 'Pending Score'}
                </span>
              </div>
            </div>

            {candidate.status === 'SelectedForDirector' && (
              <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-xs text-blue-900 flex items-center justify-between">
                <span>
                  Submitted to the School Director (the designated approving officer). Awaiting hiring decision.
                </span>
                <span className="text-[10px] font-bold bg-blue-100 px-2 py-0.5 rounded">
                  Director Approval: {candidate.directorApprovalStatus}
                </span>
              </div>
            )}

            {candidate.rejectionReason && (
              <div className="p-3 bg-red-50 rounded-xl border border-red-100 text-xs text-red-900">
                <strong>Rejection Notice:</strong> {candidate.rejectionReason}
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
