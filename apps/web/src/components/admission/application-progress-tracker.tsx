'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  FileText,
  ShieldAlert,
  ArrowRight,
  Sparkles,
} from 'lucide-react';

export type TrackerStageStatus =
  | 'Pending'
  | 'In Progress'
  | 'Completed'
  | 'Rejected'
  | 'Action Required';

export interface TrackerStage {
  step: number;
  id: string;
  name: string;
  description: string;
  status: TrackerStageStatus;
  date?: string;
  notes?: string;
}

export interface ApplicationProgressTrackerProps {
  applicationNumber: string;
  studentFullName: string;
  targetGrade: string;
  submittedAt: string;
  status: string;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  paymentVerifiedAt?: string;
  enrolledAt?: string;
  officialStudentId?: string;
  accountUsername?: string;
}

export function computeTrackerStages(props: {
  status: string;
  submittedAt: string;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  paymentVerifiedAt?: string;
  enrolledAt?: string;
  officialStudentId?: string;
  accountUsername?: string;
}): TrackerStage[] {
  const {
    status,
    submittedAt,
    admissionNotes,
    correctionRequestedNotes,
    paymentVerifiedAt,
    enrolledAt,
    officialStudentId,
    accountUsername,
  } = props;

  const isRejected = status === 'Admission Rejected' || status === 'Finance Rejected';
  const isCorrection = status === 'Correction Requested';
  const isWaitlisted = status === 'Waitlisted';
  const isApprovedByAdmission =
    status === 'Approved by Admission — Awaiting Finance' ||
    status === 'Finance Approved — Awaiting Registration' ||
    status === 'Registered / Enrolled' ||
    status === 'Transfer Student — Registered / Enrolled';
  const isFinanceApproved =
    status === 'Finance Approved — Awaiting Registration' ||
    status === 'Registered / Enrolled' ||
    status === 'Transfer Student — Registered / Enrolled';
  const isEnrolled =
    status === 'Registered / Enrolled' || status === 'Transfer Student — Registered / Enrolled';

  // Stage 1: Application Submitted
  const stage1: TrackerStage = {
    step: 1,
    id: 'stage-1',
    name: 'Application Submitted',
    description: 'Initial application, demographics, and contact information recorded.',
    status: 'Completed',
    date: submittedAt ? new Date(submittedAt).toLocaleDateString() : undefined,
  };

  // Stage 2: Admission Under Review
  let stage2Status: TrackerStageStatus = 'Pending';
  let stage2Notes: string | undefined = undefined;
  if (isCorrection) {
    stage2Status = 'Action Required';
    stage2Notes = correctionRequestedNotes || 'Correction required by Admissions Office.';
  } else if (status === 'Admission Rejected') {
    stage2Status = 'Rejected';
    stage2Notes = admissionNotes || 'Application rejected by Admissions.';
  } else if (isApprovedByAdmission || isFinanceApproved || isEnrolled) {
    stage2Status = 'Completed';
    stage2Notes = 'Ministry marks and documents verified.';
  } else {
    stage2Status = 'In Progress';
    stage2Notes = 'Admissions Committee screening credentials.';
  }

  const stage2: TrackerStage = {
    step: 2,
    id: 'stage-2',
    name: 'Admission Under Review',
    description: 'Academic transcripts and ministry results verified by Admissions Officer.',
    status: stage2Status,
    notes: stage2Notes,
  };

  // Stage 3: Admission Approved
  let stage3Status: TrackerStageStatus = 'Pending';
  let stage3Notes: string | undefined = undefined;
  if (status === 'Admission Rejected') {
    stage3Status = 'Rejected';
    stage3Notes = admissionNotes || 'Application not accepted.';
  } else if (isWaitlisted) {
    stage3Status = 'In Progress';
    stage3Notes = 'Candidate placed on Official Admissions Waitlist.';
  } else if (isApprovedByAdmission || isFinanceApproved || isEnrolled) {
    stage3Status = 'Completed';
    stage3Notes = admissionNotes || 'Official admission approved by Admission Committee.';
  }

  const stage3: TrackerStage = {
    step: 3,
    id: 'stage-3',
    name: 'Admission Approved',
    description: 'Official committee review and admission eligibility determination approved.',
    status: stage3Status,
    notes: stage3Notes,
  };

  // Stage 4: Payment Verification
  let stage4Status: TrackerStageStatus = 'Pending';
  let stage4Notes: string | undefined = undefined;
  if (status === 'Finance Rejected') {
    stage4Status = 'Rejected';
    stage4Notes = 'Payment reference rejected by Finance Office.';
  } else if (isFinanceApproved || isEnrolled) {
    stage4Status = 'Completed';
    stage4Notes = 'Transaction slip and payment reference verified.';
  } else if (status === 'Approved by Admission — Awaiting Finance') {
    stage4Status = 'In Progress';
    stage4Notes = 'Finance Office auditing transaction proof.';
  }

  const stage4: TrackerStage = {
    step: 4,
    id: 'stage-4',
    name: 'Payment Verification',
    description: 'Finance Office audit of registration fee and tuition clearance.',
    status: stage4Status,
    date: paymentVerifiedAt ? new Date(paymentVerifiedAt).toLocaleDateString() : undefined,
    notes: stage4Notes,
  };

  // Stage 5: Payment Approved
  let stage5Status: TrackerStageStatus = 'Pending';
  let stage5Notes: string | undefined = undefined;
  if (status === 'Finance Rejected') {
    stage5Status = 'Rejected';
    stage5Notes = 'Payment approval denied.';
  } else if (isFinanceApproved || isEnrolled) {
    stage5Status = 'Completed';
    stage5Notes = 'Official receipt generated. Fee clearance confirmed.';
  }

  const stage5: TrackerStage = {
    step: 5,
    id: 'stage-5',
    name: 'Payment Approved',
    description: 'Official finance clearance issued and passed to Registrar docket.',
    status: stage5Status,
    date: paymentVerifiedAt ? new Date(paymentVerifiedAt).toLocaleDateString() : undefined,
    notes: stage5Notes,
  };

  // Stage 6: Registrar Processing
  let stage6Status: TrackerStageStatus = 'Pending';
  let stage6Notes: string | undefined = undefined;
  if (isEnrolled) {
    stage6Status = 'Completed';
    stage6Notes = 'Matriculation docket processed by Chief Registrar.';
  } else if (status === 'Finance Approved — Awaiting Registration') {
    stage6Status = 'In Progress';
    stage6Notes = 'Registrar assigning cohort section, courses, and digital student ID.';
  }

  const stage6: TrackerStage = {
    step: 6,
    id: 'stage-6',
    name: 'Registrar Processing',
    description: 'Official matriculation, section assignment, and permanent register entry.',
    status: stage6Status,
    notes: stage6Notes,
  };

  // Stage 7: Registration Completed
  let stage7Status: TrackerStageStatus = 'Pending';
  let stage7Notes: string | undefined = undefined;
  if (isEnrolled) {
    stage7Status = 'Completed';
    stage7Notes = `Official enrollment finalized. Student ID: ${officialStudentId || 'Assigned'}`;
  }

  const stage7: TrackerStage = {
    step: 7,
    id: 'stage-7',
    name: 'Registration Completed',
    description: 'Student permanently enrolled in the MAFED Academy academic registry.',
    status: stage7Status,
    date: enrolledAt ? new Date(enrolledAt).toLocaleDateString() : undefined,
    notes: stage7Notes,
  };

  // Stage 8: Student Account Activated
  let stage8Status: TrackerStageStatus = 'Pending';
  let stage8Notes: string | undefined = undefined;
  if (isEnrolled && accountUsername) {
    stage8Status = 'Completed';
    stage8Notes = `Account minted: @${accountUsername}. Login credentials dispatched via email.`;
  } else if (isEnrolled) {
    stage8Status = 'In Progress';
    stage8Notes = 'Credentials minting in progress.';
  }

  const stage8: TrackerStage = {
    step: 8,
    id: 'stage-8',
    name: 'Student Account Activated',
    description: 'Student portal access activated and institutional credentials dispatched.',
    status: stage8Status,
    notes: stage8Notes,
  };

  return [stage1, stage2, stage3, stage4, stage5, stage6, stage7, stage8];
}

export const ApplicationProgressTracker: React.FC<ApplicationProgressTrackerProps> = (props) => {
  const { applicationNumber, studentFullName, targetGrade, submittedAt, status } = props;
  const stages = computeTrackerStages(props);

  const getStatusBadge = (s: TrackerStageStatus) => {
    switch (s) {
      case 'Completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Completed
          </span>
        );
      case 'In Progress':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
            <Clock className="w-3.5 h-3.5 text-sky-600 animate-pulse" />
            In Progress
          </span>
        );
      case 'Action Required':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 animate-pulse">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
            Action Required
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800 border border-red-300">
            <XCircle className="w-3.5 h-3.5 text-red-600" />
            Rejected
          </span>
        );
      case 'Pending':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200">
            <Clock className="w-3 h-3 text-slate-400" />
            Pending
          </span>
        );
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-md overflow-hidden">
      {/* Header Docket */}
      <div className="bg-gradient-to-r from-[#0C3B2E] to-[#125845] p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#D99B26] bg-[#0C3B2E]/60 px-2.5 py-0.5 rounded-md border border-[#D99B26]/30">
              Official Workflow Docket
            </span>
            <span className="text-xs font-mono font-bold text-slate-200">
              {applicationNumber}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-serif font-black mt-1">
            {studentFullName}
          </h2>
          <p className="text-xs text-slate-200 mt-0.5">
            Target Grade: <strong className="text-white">{targetGrade}</strong> · Submitted:{' '}
            {submittedAt ? new Date(submittedAt).toLocaleDateString() : 'Recent'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center bg-white/10 px-3.5 py-2 rounded-xl backdrop-blur-xs border border-white/20">
          <span className="text-[11px] uppercase tracking-wider text-slate-200 font-semibold">
            Current Stage Status:
          </span>
          <span className="text-xs font-bold text-[#D99B26] bg-[#0C3B2E] px-2.5 py-1 rounded-md border border-[#D99B26]/40">
            {status}
          </span>
        </div>
      </div>

      {/* 7-Stage Timeline */}
      <div className="p-6">
        <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500 mb-6 font-mono">
          Admissions Pipeline Progress (7 Official Stages)
        </h3>

        <div className="relative">
          {/* Vertical Track Line */}
          <div className="absolute left-4 sm:left-5 top-4 bottom-4 w-0.5 bg-slate-200 -z-0" />

          <div className="space-y-6 relative z-10">
            {stages.map((stage) => {
              const isDone = stage.status === 'Completed';
              const isCurrent = stage.status === 'In Progress' || stage.status === 'Action Required';
              const isBad = stage.status === 'Rejected';

              return (
                <div key={stage.id} className="flex items-start gap-4 sm:gap-5">
                  {/* Step Bubble Indicator */}
                  <div
                    className={`w-8 sm:w-10 h-8 sm:h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 border-2 transition-all shadow-xs ${
                      isDone
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : isBad
                        ? 'bg-red-600 border-red-600 text-white'
                        : isCurrent
                        ? 'bg-[#0C3B2E] border-[#D99B26] text-[#D99B26] ring-4 ring-[#0C3B2E]/15'
                        : 'bg-white border-slate-300 text-slate-400'
                    }`}
                  >
                    {isDone ? '✓' : isBad ? '✕' : stage.step}
                  </div>

                  {/* Step Body Card */}
                  <div
                    className={`flex-1 p-4 rounded-xl border transition-all ${
                      isCurrent
                        ? 'bg-amber-50/40 border-amber-300/80 shadow-xs'
                        : isDone
                        ? 'bg-slate-50/70 border-slate-200'
                        : 'bg-white border-slate-100 opacity-80'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono">
                          Stage {stage.step} of 7
                        </span>
                        <h4 className="text-sm sm:text-base font-bold text-slate-900 font-serif">
                          {stage.name}
                        </h4>
                      </div>
                      <div>{getStatusBadge(stage.status)}</div>
                    </div>

                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {stage.description}
                    </p>

                    {stage.notes && (
                      <div
                        className={`mt-2.5 p-2.5 rounded-lg text-xs font-medium ${
                          stage.status === 'Action Required'
                            ? 'bg-amber-100 border border-amber-300 text-amber-900 font-semibold'
                            : stage.status === 'Rejected'
                            ? 'bg-red-50 border border-red-200 text-red-900'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        <strong>Note:</strong> {stage.notes}
                      </div>
                    )}

                    {stage.date && (
                      <p className="text-[11px] text-slate-400 mt-2 font-mono">
                        Updated: {stage.date}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
