'use client';

import React, { useState } from 'react';
import {
  GraduationCap,
  FileCheck2,
  Calendar,
  CheckCircle,
  XCircle,
  Search,
  Filter,
  Eye,
  Clock,
  UserCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useAdmissionStatus } from '@/lib/admissions';

interface ApplicantDossier {
  id: string;
  applicationNumber: string;
  fullName: string;
  gradeTarget: string;
  streamTarget: string;
  submittedAt: string;
  documentsVerified: boolean;
  examScore?: number;
  status: 'SUBMITTED' | 'DOCS_VERIFIED' | 'EXAM_SCHEDULED' | 'OFFER_EXTENDED' | 'REJECTED';
}

const INITIAL_APPLICANTS: ApplicantDossier[] = [
  {
    id: 'app-01',
    applicationNumber: 'ADM-2026-000101',
    fullName: 'Abel Yohannes Mekonnen',
    gradeTarget: 'Grade 9',
    streamTarget: 'Foundation Secondary',
    submittedAt: 'Today, 10:14 AM',
    documentsVerified: true,
    examScore: 88,
    status: 'OFFER_EXTENDED',
  },
  {
    id: 'app-02',
    applicationNumber: 'ADM-2026-000102',
    fullName: 'Lensa Girma Beyene',
    gradeTarget: 'Grade 11',
    streamTarget: 'Natural Science STEM',
    submittedAt: 'Today, 09:20 AM',
    documentsVerified: true,
    examScore: 92,
    status: 'OFFER_EXTENDED',
  },
  {
    id: 'app-03',
    applicationNumber: 'ADM-2026-000103',
    fullName: 'Eyob Fikru Kassaye',
    gradeTarget: 'Grade 10',
    streamTarget: 'Foundation Secondary',
    submittedAt: 'Yesterday, 04:30 PM',
    documentsVerified: false,
    status: 'SUBMITTED',
  },
  {
    id: 'app-04',
    applicationNumber: 'ADM-2026-000104',
    fullName: 'Saron Daniel Wolde',
    gradeTarget: 'Grade 11',
    streamTarget: 'Social Science',
    submittedAt: 'Yesterday, 02:15 PM',
    documentsVerified: true,
    examScore: 74,
    status: 'EXAM_SCHEDULED',
  },
];

export default function AdmissionOfficerConsolePage() {
  const { isOpen: isAdmissionOpen, setAdmissionStatus } = useAdmissionStatus();
  const [applicants, setApplicants] = useState<ApplicantDossier[]>(INITIAL_APPLICANTS);
  const [filterText, setFilterText] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const filteredApplicants = applicants.filter((a) => {
    const matchesSearch =
      a.fullName.toLowerCase().includes(filterText.toLowerCase()) ||
      a.applicationNumber.toLowerCase().includes(filterText.toLowerCase());

    if (statusFilter === 'ALL') return matchesSearch;
    return matchesSearch && a.status === statusFilter;
  });

  const handleVerifyDocs = (id: string) => {
    setApplicants((prev) =>
      prev.map((a) => (a.id === id ? { ...a, documentsVerified: true, status: 'DOCS_VERIFIED' } : a))
    );
    setActionFeedback(`Credentials verified for dossier ${id}. Documents marked validated under SC-23.`);
  };

  const handleExtendOffer = (id: string) => {
    setApplicants((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: 'OFFER_EXTENDED' } : a))
    );
    setActionFeedback(`Formal admission offer extended for applicant ${id}. Notification sent via SMS/Email.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <GraduationCap className="w-4 h-4" />
          <span>Prospective Student Intake & Screening · ACT-05</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Admissions Officer Portal
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Applicant dossier screening, prerequisite document verification, and entrance evaluation scoring
        </p>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_05}
        customNotice="Admissions Officer Authority: Application screening, birth certificate / transcript verification, and entrance exam scheduling. Direct student matriculation requires Registrar clearance."
      />

      {/* Dynamic Admission Campaign Status Control (Controlled by ACT-05) */}
      <Card className="p-5 border-l-4 border-l-[#0C3B2E] bg-white shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Institutional Admission Window Control
              </span>
              <Badge variant={isAdmissionOpen ? 'active' : 'neutral'}>
                {isAdmissionOpen ? 'WINDOW OPEN' : 'WINDOW CLOSED'}
              </Badge>
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Academic Year 2025–2026 Public Intake Window
            </h3>
            <p className="text-xs text-slate-500">
              {isAdmissionOpen
                ? 'Public application portal is OPEN. Visitors can start new applications and view "Apply Now" buttons.'
                : 'Public application portal is CLOSED. Visitors cannot start applications ("Admissions are currently closed" is displayed).'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isAdmissionOpen ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAdmissionStatus(false);
                  setActionFeedback('Admissions campaign closed by Admissions Officer. Public landing page updated to closed state.');
                }}
                className="text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
              >
                Close Admissions Window
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setAdmissionStatus(true);
                  setActionFeedback('Admissions campaign opened by Admissions Officer. Public landing page updated to open state with Apply Now.');
                }}
                className="text-xs bg-[#0C3B2E] hover:bg-[#08281F]"
              >
                Open Admissions Window
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Intake Funnel KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Dossiers</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">342</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">2017 E.C.</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Intake window open for Semester I
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Documents Verified</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">298</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">87.1%</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>SC-23 Document Screening</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Entrance Exam Avg</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">81.4%</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">Scored</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Math, English & General Science
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Offers Extended</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">185</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">54.0%</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-slate-400" />
            <span>Ready for Registrar matriculation</span>
          </div>
        </Card>
      </div>

      {actionFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{actionFeedback}</span>
          <button onClick={() => setActionFeedback(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Applicant Screening Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-stitch-gold-700" />
              Applicant Dossier Screening Docket (MOD-03, WF-01)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Review credential documents, schedule entrance exams, and approve offers
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by code or name..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="DOCS_VERIFIED">Docs Verified</option>
              <option value="EXAM_SCHEDULED">Exam Scheduled</option>
              <option value="OFFER_EXTENDED">Offer Extended</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Application No.</th>
                <th className="py-2.5 px-3">Applicant Name</th>
                <th className="py-2.5 px-3">Target Placement</th>
                <th className="py-2.5 px-3">Docs Screened</th>
                <th className="py-2.5 px-3">Exam Score</th>
                <th className="py-2.5 px-3">Admission State</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredApplicants.map((app) => (
                <tr key={app.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {app.applicationNumber}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">{app.fullName}</td>
                  <td className="py-3 px-3 text-slate-600">
                    <span className="font-semibold text-slate-700">{app.gradeTarget}</span>
                    <span className="text-slate-400 block text-[11px]">{app.streamTarget}</span>
                  </td>
                  <td className="py-3 px-3">
                    {app.documentsVerified ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleVerifyDocs(app.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-stitch-gold-700 hover:underline"
                      >
                        Verify Docs
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono">
                    {app.examScore !== undefined ? (
                      <span className="font-bold text-slate-900">{app.examScore} / 100</span>
                    ) : (
                      <span className="text-slate-400 italic">Pending</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={
                        app.status === 'OFFER_EXTENDED'
                          ? 'px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold'
                          : app.status === 'EXAM_SCHEDULED'
                          ? 'px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-bold'
                          : 'px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold'
                      }
                    >
                      {app.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {app.status !== 'OFFER_EXTENDED' ? (
                      <button
                        type="button"
                        onClick={() => handleExtendOffer(app.id)}
                        className="px-2.5 py-1 rounded-lg bg-stitch-primary text-white text-[11px] font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs"
                      >
                        Extend Offer
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400">Offer Sent</span>
                    )}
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
