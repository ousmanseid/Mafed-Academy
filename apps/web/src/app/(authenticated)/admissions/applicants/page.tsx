'use client';

import React, { useState } from 'react';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import {
  Users,
  Search,
  Filter,
  GraduationCap,
  Eye,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  UserCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function AdmissionsApplicantsPage() {
  const { applicants } = useAdmissionsStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [gradeFilter, setGradeFilter] = useState('ALL');

  const filteredApplicants = applicants.filter((app) => {
    const matchesSearch =
      app.fullName.toLowerCase().includes(search.toLowerCase()) ||
      app.applicationNumber.toLowerCase().includes(search.toLowerCase()) ||
      app.parentName.toLowerCase().includes(search.toLowerCase());

    const matchesStatus = statusFilter === 'ALL' || app.status === statusFilter;
    const matchesGrade = gradeFilter === 'ALL' || app.gradeTarget.includes(gradeFilter);

    return matchesSearch && matchesStatus && matchesGrade;
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Intake Queue & Triage · WF-01 / UC-05..UC-09
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Applicant Intake Dossiers & Triage Queue
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authoritative pre-enrollment review queue for secondary and primary applicant registrations.
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by candidate name, application number, or guardian..."
            className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-hidden"
        >
          <option value="ALL">All Lifecycle Statuses</option>
          <option value="Submitted">Submitted (New)</option>
          <option value="DocumentsIncomplete">Documents Incomplete</option>
          <option value="UnderReview">Under Review</option>
          <option value="ReadyForDecision">Ready for Decision</option>
          <option value="OfferExtended">Offer Extended</option>
          <option value="WaitingList">Waiting List</option>
          <option value="Rejected">Rejected</option>
        </select>

        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-hidden"
        >
          <option value="ALL">All Cohort Targets</option>
          <option value="Grade 9">Grade 9</option>
          <option value="Grade 10">Grade 10</option>
          <option value="Grade 11">Grade 11</option>
          <option value="Grade 12">Grade 12</option>
        </select>
      </div>

      {/* Applicants Table */}
      <Card className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-4 px-6">Dossier / Application Ref</th>
                <th className="py-4 px-4">Candidate & Guardian</th>
                <th className="py-4 px-4">Cohort & Pathway</th>
                <th className="py-4 px-4">Documents & Assessment</th>
                <th className="py-4 px-4">Lifecycle Status</th>
                <th className="py-4 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {filteredApplicants.map((app) => (
                <tr key={app.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-4 px-6">
                    <span className="font-mono font-bold text-slate-900 block">{app.applicationNumber}</span>
                    <span className="text-[11px] text-slate-400 mt-0.5 block">{app.submittedAt}</span>
                  </td>

                  <td className="py-4 px-4">
                    <span className="font-bold text-slate-900 block">{app.fullName}</span>
                    <span className="text-[11px] text-slate-500 block">
                      Parent: {app.parentName} ({app.parentPhone})
                    </span>
                  </td>

                  <td className="py-4 px-4">
                    <span className="font-semibold text-slate-800 block">{app.gradeTarget}</span>
                    <span className="text-[11px] text-slate-500 block">{app.streamTarget}</span>
                    <span className="text-[10px] font-bold text-[#0C3B2E] bg-emerald-50 px-1.5 py-0.5 rounded mt-1 inline-block">
                      {app.pathway} Student
                    </span>
                  </td>

                  <td className="py-4 px-4">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      {app.documentsVerified ? (
                        <span className="text-emerald-700 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Docs Verified
                        </span>
                      ) : (
                        <span className="text-amber-700 font-bold flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> Pending Docs
                        </span>
                      )}
                    </div>
                    {app.entranceExamScore !== undefined && (
                      <span className="text-[11px] text-slate-600 block mt-1">
                        Exam Score: <strong>{app.entranceExamScore}%</strong>
                      </span>
                    )}
                  </td>

                  <td className="py-4 px-4">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        app.status === 'OfferExtended'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : app.status === 'ReadyForDecision'
                          ? 'bg-blue-50 text-blue-800 border border-blue-200'
                          : app.status === 'WaitingList'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : app.status === 'Rejected'
                          ? 'bg-red-50 text-red-800 border border-red-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {app.status}
                    </span>
                  </td>

                  <td className="py-4 px-6 text-right">
                    <a
                      href="/admissions/documents"
                      className="text-[#0C3B2E] hover:underline font-bold text-xs"
                    >
                      Review Dossier
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
