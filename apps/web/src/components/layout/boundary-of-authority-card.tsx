'use client';

import React from 'react';
import { ShieldCheck, Info, AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ActorCode } from '@mafed/shared';

export interface BoundaryOfAuthorityCardProps {
  actorCode: ActorCode | string;
  roleTitle: string;
  scope?: string;
  className?: string;
}

export const ACTOR_AUTHORITY_BOUNDARIES: Record<
  string,
  {
    boundarySummary: string;
    allowedScope: string;
    restrictedScope: string;
    bannerNotice?: string;
  }
> = {
  [ActorCode.ACT_01]: {
    boundarySummary: 'Technical control only. Academic, finance and HR records stay with school officers.',
    allowedScope: 'System infra, security policies, user accounts & encrypted backups',
    restrictedScope: 'Cannot alter academic grades, student attendance, or fiscal ledgers',
    bannerNotice: 'Super Administrator Mode: Technical control only. Academic, finance and HR records stay with school officers.',
  },
  [ActorCode.ACT_02]: {
    boundarySummary: 'General operations and school settings. Grade modification and ledger edits restricted to assigned officers.',
    allowedScope: 'School calendar, room allocation, timetable layouts, notifications',
    restrictedScope: 'Cannot override locked assessments or edit audited bank receipts',
  },
  [ActorCode.ACT_03]: {
    boundarySummary: 'Executive oversight, policy sign-off, and institutional appeals. Direct operational data entry delegated.',
    allowedScope: 'Institutional dashboard, suspension approval, staff tenure sign-off',
    restrictedScope: 'Operational data entry must originate from department heads/registrars',
  },
  [ActorCode.ACT_04]: {
    boundarySummary: 'Official academic records, transcripts, enrollments, and status changes. Financial ledger edits restricted.',
    allowedScope: 'Student records, section assignment, grade transcripts, graduation audits',
    restrictedScope: 'Cannot create fee receipts, alter tuition fee structures, or grant waivers',
  },
  [ActorCode.ACT_05]: {
    boundarySummary: 'Application intake, applicant credential verification, and entrance exam scheduling.',
    allowedScope: 'Applicant intake screening, birth cert verification, screening status',
    restrictedScope: 'Cannot matriculate applicants directly without Registrar clearance',
  },
  [ActorCode.ACT_06]: {
    boundarySummary: 'Staff records, contracts, leaves, and professional credentials. Student marks & fee ledgers restricted.',
    allowedScope: 'Staff profiles, leave requests, performance appraisals, credentials',
    restrictedScope: 'Cannot view or modify student grades or financial books',
  },
  [ActorCode.ACT_07]: {
    boundarySummary: 'Fee structures, invoicing, ETB payment reconciliation, and fiscal ledger management. Academic records restricted.',
    allowedScope: 'Tuition invoices, Telebirr/CBE reconciliation, receipts, payroll',
    restrictedScope: 'Cannot alter academic transcripts, attendance records, or student status',
  },
  [ActorCode.ACT_08]: {
    boundarySummary: 'Curriculum delivery, attendance marking, and continuous assessment entry within assigned classes & subjects.',
    allowedScope: 'Attendance marking, assessment entry, lesson notes for assigned periods',
    restrictedScope: 'Cannot edit marks once locked/submitted; cannot access unassigned classes',
  },
  [ActorCode.ACT_09]: {
    boundarySummary: 'Curriculum review, subject mark verification, and departmental teacher mentorship within subject domain.',
    allowedScope: 'Department syllabus, mark moderation across department, teacher reviews',
    restrictedScope: 'Cannot modify marks outside assigned academic department',
  },
  [ActorCode.ACT_10]: {
    boundarySummary: 'Grade-level pastoral care, section balancing, cross-subject student standing, and disciplinary escalations.',
    allowedScope: 'Grade section cohort reviews, disciplinary hearings, pastoral interventions',
    restrictedScope: 'Cannot alter subject curriculum or edit audited financial receipts',
  },
  [ActorCode.ACT_11]: {
    boundarySummary: 'Personal learning portal, timetable, verified marks, attendance history, and fee invoice viewer.',
    allowedScope: 'Personal profile, class timetable, homework submission, published marks',
    restrictedScope: 'Read-only access to academic history and billing vouchers',
  },
  [ActorCode.ACT_12]: {
    boundarySummary: 'Authorized multi-child progress dashboard, attendance alerts, payment receipts, and teacher communications.',
    allowedScope: 'Linked children records, fee settlement, teacher messaging, report cards',
    restrictedScope: 'Access strictly limited to verified, linked biological/legal wards',
  },
  [ActorCode.ACT_13]: {
    boundarySummary: 'Application form submission, prerequisite document uploads, and tracking status.',
    allowedScope: 'Prospective applicant dossier submission, fee voucher upload',
    restrictedScope: 'Cannot access internal student, staff, or academic systems',
  },
  [ActorCode.ACT_14]: {
    boundarySummary: 'Hardware assets, network health, first-tier password resets, and audit trail inspection assistance.',
    allowedScope: 'Device inventory, lab workstations, first-line credentials assistance',
    restrictedScope: 'Cannot alter user permissions, access audit secrets, or view grades',
  },
  [ActorCode.ACT_15]: {
    boundarySummary: 'Read-only strategic oversight, quarterly financial statements, accreditation reviews, and governance audit pack.',
    allowedScope: 'Quarterly academic analytics, board packs, financial balance sheets',
    restrictedScope: 'Strictly read-only; cannot modify individual operational records',
  },
  [ActorCode.ACT_16]: {
    boundarySummary: 'Read-only compliance inspection, immutable audit logs, financial reconciliation, and grading verifications.',
    allowedScope: 'Read-only forensic audit trail, tax receipts, grade lock logs',
    restrictedScope: 'Strictly read-only; all database queries cryptographically logged',
  },
};

export const BoundaryOfAuthorityCard: React.FC<BoundaryOfAuthorityCardProps> = ({
  actorCode,
  roleTitle,
  scope,
  className,
}) => {
  const boundaryInfo = ACTOR_AUTHORITY_BOUNDARIES[actorCode] || {
    boundarySummary: 'Institutional role-based access control enforced under MAFED Academy security policies.',
    allowedScope: 'Authorized operations matching institutional assignment',
    restrictedScope: 'Operations outside explicit role authorization are rejected and logged',
  };

  return (
    <div
      className={cn(
        'p-3.5 rounded-xl bg-stitch-primary-900/80 border border-stitch-primary-700/70 text-white shadow-inner',
        className
      )}
    >
      <div className="flex items-center gap-2 mb-2">
        <ShieldCheck className="w-4 h-4 text-stitch-gold shrink-0" />
        <span className="text-[11px] font-bold uppercase tracking-wider text-stitch-gold">
          Boundary of Authority
        </span>
      </div>

      <div className="text-[11px] text-stitch-primary-100 font-medium leading-relaxed mb-2.5">
        {boundaryInfo.boundarySummary}
      </div>

      <div className="space-y-1.5 pt-2 border-t border-stitch-primary-700/60 text-[10px]">
        <div className="flex items-start gap-1.5 text-stitch-primary-200">
          <span className="font-semibold text-emerald-400 shrink-0">Permitted:</span>
          <span className="line-clamp-2">{boundaryInfo.allowedScope}</span>
        </div>
        <div className="flex items-start gap-1.5 text-stitch-primary-300">
          <span className="font-semibold text-amber-300 shrink-0">Boundary:</span>
          <span className="line-clamp-2">{boundaryInfo.restrictedScope}</span>
        </div>
        {scope && (
          <div className="flex items-center gap-1.5 text-stitch-gold pt-1">
            <span className="font-semibold">Scope:</span>
            <span>{scope}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export interface PrivilegeBannerProps {
  actorCode: ActorCode | string;
  customNotice?: string;
  className?: string;
}

export const PrivilegeBanner: React.FC<PrivilegeBannerProps> = ({
  actorCode,
  customNotice,
  className,
}) => {
  const boundaryInfo = ACTOR_AUTHORITY_BOUNDARIES[actorCode];
  const notice = customNotice || boundaryInfo?.bannerNotice || boundaryInfo?.boundarySummary;

  if (!notice) return null;

  return (
    <div
      className={cn(
        'bg-[#FDF5E6] border border-[#F5E6CC] rounded-xl px-4 py-3 flex items-center gap-3 text-slate-800 text-xs shadow-xs',
        className
      )}
      role="note"
      aria-label="Boundary of Authority Banner"
    >
      <Info className="w-4 h-4 text-stitch-gold-700 shrink-0" />
      <span className="font-medium flex-1 leading-relaxed">{notice}</span>
    </div>
  );
};
