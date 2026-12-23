'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  FolderOpen,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ApplicationFilterBar, useApplicationList } from '@/components/admission/application-filters';
import {
  getReadableAdmissionStatus,
  getAdmissionStatusBadgeClass,
} from '@/lib/admissions-normalize';

export default function AdmissionsApplicantsPage() {
  const list = useApplicationList();
  const { rows: filteredApplicants, isLoading, reload } = list;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Intake Queue &amp; Triage · Applicant Files
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Applicant Intake Dossiers &amp; Triage Queue
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Applications waiting for review, newest first.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void reload(false, true)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 self-start cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <ApplicationFilterBar list={list} />

      <Card className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-4 px-6">Dossier / Application Ref</th>
                <th className="py-4 px-4">Candidate &amp; Guardian</th>
                <th className="py-4 px-4">Grade &amp; Pathway</th>
                <th className="py-4 px-4">Documents</th>
                <th className="py-4 px-4">Lifecycle Status</th>
                <th className="py-4 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {filteredApplicants.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    {isLoading ? 'Loading applications...' : 'No applications match your filter criteria.'}
                  </td>
                </tr>
              ) : (
                filteredApplicants.map((app) => {
                  const allVerified =
                    app.documents.length > 0 &&
                    app.documents.every((d) => d.verificationStatus === 'Verified');
                  return (
                    <tr key={app.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-4 px-6">
                        <span className="font-mono font-bold text-slate-900 block">
                          {app.applicationNumber}
                        </span>
                        <span className="text-[11px] text-slate-400 mt-0.5 block">
                          {new Date(app.submittedAt).toLocaleDateString()}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <span className="font-bold text-slate-900 block">{app.studentFullName}</span>
                        <span className="text-[11px] text-slate-500 block">
                          Guardian: {app.guardianFullName || 'N/A'} ({app.guardianPhone || app.phone})
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <span className="font-semibold text-slate-800 block">{app.targetGrade}</span>
                        <span className="text-[11px] text-slate-500 block">{app.streamPreference}</span>
                        <span className="text-[10px] font-bold text-[#0B1843] bg-[#F2F4FA] px-1.5 py-0.5 rounded mt-1 inline-block">
                          {app.pathway} Student
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        {allVerified ? (
                          <span className="text-emerald-700 font-bold inline-flex items-center gap-1 text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> {app.documents.length} Verified
                          </span>
                        ) : (
                          <span className="text-amber-700 font-bold inline-flex items-center gap-1 text-[11px]">
                            <Clock className="w-3.5 h-3.5" /> {app.documents.length} Attached
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${getAdmissionStatusBadgeClass(app.status)}`}>
                          {getReadableAdmissionStatus(app.status)}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right">
                        <Link
                          href={`/admissions/applications/${encodeURIComponent(app.applicationNumber)}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1843] text-white hover:bg-[#07102E] font-bold text-xs"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-[#B07D4F]" />
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
