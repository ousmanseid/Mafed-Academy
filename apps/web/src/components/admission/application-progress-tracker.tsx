'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  CreditCard,
  GraduationCap,
  ShieldAlert,
  XCircle,
  Send,
  FileText,
  UserCheck,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

export type TrackerStageStatus =
  | 'Completed'
  | 'In Progress'
  | 'Pending'
  | 'Rejected'
  | 'Action Required';

export interface TrackerStage {
  step: number;
  id: string;
  name: string;
  description: string;
  status: TrackerStageStatus;
  notes?: string;
}

export interface ApplicationProgressTrackerProps {
  applicationNumber: string;
  studentFullName: string;
  targetGrade: string;
  pathway: string;
  submittedAt: string;
  status: string;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  rejectionReason?: string;
  financeStatus?: string;
  financeNotes?: string;
  paymentRequiredEtb?: number;
  paymentVerifiedAt?: string;
  enrolledAt?: string;
  officialStudentId?: string;
  accountUsername?: string;
  onActionRequiredClick?: () => void;
}

export function getHumanStatusLabel(rawStatus: string, financeStatus?: string): string {
  switch (rawStatus) {
    case 'Submitted':
      return 'Application Submitted · Waiting for Admission Review';
    case 'UnderReview':
      return 'Under Document Verification';
    case 'NeedsCorrection':
    case 'Correction Requested':
      return 'Correction Requested by Admission Office';
    case 'ApprovedByAdmissions':
    case 'Admission Approved':
    case 'FinancePending':
      return 'Approved by Admission · Waiting for the online fee payment';
    case 'FinanceRejected':
      return 'Fee payment not accepted';
    case 'PaymentVerified':
    case 'Payment Verified':
      return 'Payment Verified · Sent to Registrar';
    case 'Enrolled':
    case 'Enrollment Confirmed':
      return 'Registration Completed';
    case 'Rejected':
    case 'Admission Rejected':
      return 'Rejected';
    case 'WaitingList':
      return 'Placed on Admission Waitlist';
    default:
      return financeStatus === 'Verified'
        ? 'Payment Verified · Sent to Registrar'
        : rawStatus || 'Application Submitted';
  }
}

export interface ComputeTrackerStagesInput {
  submittedAt?: string;
  status: string;
  financeStatus?: string;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  rejectionReason?: string;
  financeNotes?: string;
  paymentRequiredEtb?: number;
  paymentVerifiedAt?: string;
  enrolledAt?: string;
  officialStudentId?: string;
  accountUsername?: string;
}

export function computeTrackerStages({
  submittedAt,
  status,
  financeStatus,
  admissionNotes,
  correctionRequestedNotes,
  rejectionReason,
  financeNotes,
  paymentRequiredEtb = 0,
  paymentVerifiedAt,
  enrolledAt,
  officialStudentId,
  accountUsername,
}: ComputeTrackerStagesInput): TrackerStage[] {
  const isRejected = status === 'Rejected' || status === 'Admission Rejected';
  const isNeedsCorrection = status === 'NeedsCorrection' || status === 'Correction Requested';
  const isUnderReview = status === 'UnderReview';
  const isEnrolled =
    status === 'Enrolled' ||
    status === 'Enrollment Confirmed' ||
    status === 'Registered / Enrolled';
  const isFinanceRejected = status === 'FinanceRejected';
  const isPaymentVerified =
    status === 'PaymentVerified' || status === 'Payment Verified' || isEnrolled;
  // The application fee may be paid online before the Admissions decision (verified, application still in review).
  const feePaidEarly = !isPaymentVerified && !isRejected && financeStatus === 'Verified';
  const isApprovedByAdm =
    status === 'ApprovedByAdmissions' ||
    status === 'Admission Approved' ||
    status === 'FinancePending' ||
    isFinanceRejected ||
    isPaymentVerified;

  return [
    {
      step: 1,
      id: 'submitted',
      name: 'Application Submitted',
      description: 'Application docket & supporting documents recorded in PostgreSQL.',
      status: 'Completed',
      notes: submittedAt
        ? `Submitted on ${new Date(submittedAt).toLocaleDateString()}`
        : undefined,
    },
    {
      step: 2,
      id: 'admission_review',
      name: isUnderReview
        ? 'Under Document Verification'
        : isNeedsCorrection
          ? 'Action Required: Correction Requested'
          : isRejected
            ? 'Application Rejected'
            : isApprovedByAdm
              ? 'Approved by Admission'
              : 'Waiting for Admission Review',
      description:
        'Admission Officer examines Ministry exam results / transcripts at original quality.',
      status: isRejected
        ? 'Rejected'
        : isNeedsCorrection
          ? 'Action Required'
          : isApprovedByAdm
            ? 'Completed'
            : 'In Progress',
      notes: isRejected
        ? rejectionReason || admissionNotes || 'Application did not pass admission screening.'
        : isNeedsCorrection
          ? correctionRequestedNotes || admissionNotes || 'Please upload corrected documents below.'
          : admissionNotes || undefined,
    },
    {
      step: 3,
      id: 'finance_verification',
      name: isFinanceRejected
        ? 'Payment Verification Rejected'
        : isPaymentVerified || feePaidEarly
          ? 'Payment Verified'
          : 'Waiting for the online fee payment',
      description: `Registration fee${paymentRequiredEtb > 0 ? ` (${paymentRequiredEtb.toLocaleString()} ETB)` : ''} is paid online with Chapa. It counts once the school has verified the payment with Chapa; the receipt is issued at once.`,
      status: isRejected
        ? 'Pending'
        : isFinanceRejected
          ? 'Action Required'
          : isPaymentVerified || feePaidEarly
            ? 'Completed'
            : isApprovedByAdm
              ? 'In Progress'
              : 'Pending',
      notes: isFinanceRejected
        ? financeNotes || 'Please contact Finance Office to clarify payment transaction.'
        : isPaymentVerified
          ? `Payment confirmed${paymentVerifiedAt ? ` on ${new Date(paymentVerifiedAt).toLocaleDateString()}` : ''}`
          : feePaidEarly
            ? 'Registration fee paid. The application goes to the Registrar once Admissions approves it.'
            : undefined,
    },
    {
      step: 4,
      id: 'registrar_routing',
      name: 'Sent to Registrar',
      description:
        'Application transferred automatically to Office of the Registrar for grade/section & course placement.',
      status: isEnrolled
        ? 'Completed'
        : isPaymentVerified
          ? 'In Progress'
          : 'Pending',
    },
    {
      step: 5,
      id: 'registration_completed',
      name: 'Registration Completed',
      description:
        'Permanent MAFED Student ID assigned and Student Portal credentials sent to registered email.',
      status: isEnrolled ? 'Completed' : 'Pending',
      notes: isEnrolled
        ? `Student ID: ${officialStudentId || 'Assigned'}${accountUsername ? ` · Username: ${accountUsername}` : ''}${enrolledAt ? ` · Completed ${new Date(enrolledAt).toLocaleDateString()}` : ''}`
        : undefined,
    },
  ];
}

export const ApplicationProgressTracker: React.FC<ApplicationProgressTrackerProps> = ({
  applicationNumber,
  studentFullName,
  targetGrade,
  pathway,
  submittedAt,
  status,
  financeStatus,
  admissionNotes,
  correctionRequestedNotes,
  rejectionReason,
  financeNotes,
  paymentRequiredEtb = 0,
  paymentVerifiedAt,
  enrolledAt,
  officialStudentId,
  accountUsername,
  onActionRequiredClick,
}) => {
  const stages = computeTrackerStages({
    submittedAt,
    status,
    financeStatus,
    admissionNotes,
    correctionRequestedNotes,
    rejectionReason,
    financeNotes,
    paymentRequiredEtb,
    paymentVerifiedAt,
    enrolledAt,
    officialStudentId,
    accountUsername,
  });

  const getStatusBadge = (stageStatus: TrackerStageStatus) => {
    switch (stageStatus) {
      case 'Completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Completed
          </span>
        );
      case 'In Progress':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Current Stage
          </span>
        );
      case 'Action Required':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
            Action Required
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800 border border-red-200">
            <XCircle className="w-3.5 h-3.5 text-red-600" />
            Rejected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
            Pending
          </span>
        );
    }
  };

  return (
    <Card className="border-slate-200 shadow-sm overflow-hidden bg-white">
      <div className="bg-[#0B1843] text-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#B07D4F] font-bold">
            Official Application Progress
          </p>
          <h3 className="text-lg font-bold mt-0.5">
            {studentFullName} &middot; {applicationNumber}
          </h3>
          <p className="text-xs text-slate-200/80 mt-0.5">
            {targetGrade} &middot; Pathway: {pathway}
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold">
          {getHumanStatusLabel(status)}
        </span>
      </div>

      <CardContent className="p-6 space-y-4">
        {stages.map((stage) => {
          const isCurrent = stage.status === 'In Progress' || stage.status === 'Action Required';
          const isBad = stage.status === 'Rejected';
          return (
            <div
              key={stage.id}
              className={`rounded-xl border p-4 transition-colors ${
                isBad
                  ? 'bg-red-50/70 border-red-200'
                  : stage.status === 'Action Required'
                    ? 'bg-amber-50/80 border-amber-300'
                    : stage.status === 'Completed'
                      ? 'bg-emerald-50/40 border-emerald-200'
                      : isCurrent
                        ? 'bg-slate-50 border-[#0B1843]/30'
                        : 'bg-white border-slate-100 opacity-75'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <div
                    className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      stage.status === 'Completed'
                        ? 'bg-emerald-600 text-white'
                        : isBad
                          ? 'bg-red-600 text-white'
                          : isCurrent
                            ? 'bg-[#540518] text-white'
                            : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {stage.step === 1 && <FileText className="h-4 w-4" />}
                    {stage.step === 2 && <FileCheck2 className="h-4 w-4" />}
                    {stage.step === 3 && <CreditCard className="h-4 w-4" />}
                    {stage.step === 4 && <Send className="h-4 w-4" />}
                    {stage.step === 5 && <GraduationCap className="h-4 w-4" />}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{stage.name}</h4>
                    <p className="text-xs text-slate-600 mt-0.5">{stage.description}</p>
                    {stage.notes && (
                      <p
                        className={`text-xs mt-2 p-2 rounded-lg font-medium ${
                          isBad
                            ? 'bg-red-100 text-red-900'
                            : stage.status === 'Action Required'
                              ? 'bg-amber-100 text-amber-950'
                              : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {stage.notes}
                      </p>
                    )}
                    {stage.status === 'Action Required' && onActionRequiredClick && (
                      <button
                        type="button"
                        onClick={onActionRequiredClick}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1843] underline"
                      >
                        <UserCheck className="h-3.5 w-3.5" /> Submit Corrections Now
                      </button>
                    )}
                  </div>
                </div>
                {getStatusBadge(stage.status)}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
};
