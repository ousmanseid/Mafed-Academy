'use client';

import { useFirstAnswer } from './first-answers';
import { dayText } from '@/components/student-records/api';
import { extractApiError } from './api-error';

// ZERO-MOCK: Guardian portal state is hydrated strictly from PostgreSQL via /api/v1/parents/portal.

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch } from './client-cache';
import { announceDataLoad, onDataRetry } from './section-loader';
import { uploadStudentFile } from './use-student-store';
import { createSharedRoleStore } from './shared-role-store';

export interface GuardianPortalProfile {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  secondaryPhone?: string;
  nationalIdNumber: string;
  addressSubcity: string;
  addressWoreda?: string;
  addressHouseNo?: string;
  addressCity?: string;
  occupation: string;
  employer?: string;
  preferredChannel: 'SMS' | 'EMAIL' | 'PORTAL' | string;
  relationshipType: string;
  username: string;
  accountStatus: string;
  mustChangePassword?: boolean;
  verifiedAt?: string;
}

export interface GuardianWardEnrollmentItem {
  id: string;
  academicYearId: string;
  academicYear: string;
  gradeName: string;
  sectionName?: string | null;
  streamName?: string | null;
  status: string;
}

export interface GuardianWardItem {
  linkId: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  firstName: string;
  lastName: string;
  gender: string;
  lifecycleStatus: string;
  relationshipType: string;
  isPrimary: boolean;
  verificationStatus: 'Pending' | 'MoreDocumentsRequested' | 'Verified' | 'Rejected' | 'Revoked' | string;
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
  accessRestricted: boolean;
  remarks?: string | null;
  rejectionReason?: string | null;
  legalDocumentFileId?: string | null;
  academicYear: string;
  grade: string;
  section: string;
  stream: string;
  campus: string;
  enrollments: GuardianWardEnrollmentItem[];
  enrolledSubjects: any[];
  academicHistory: any[];
  digitalIdCard: { id: string; cardSerial: string; verifyUrl?: string | null; status: string; issuedAt: string } | null;
  cumulativeAverage: number | null;
  averageLabel: string;
  cohortRank: string;
  cohortRankLabel: string;
  attendance: Array<{
    id: string;
    attendanceDate: string;
    periodNo: number | null;
    status: string;
    subjectName?: string | null;
    subjectCode?: string | null;
    instructorName?: string | null;
    recordedByName?: string | null;
  }>;
  attendancePct: number;
  totalSessions: number;
  presentSessions: number;
  lateSessions: number;
  excusedSessions: number;
  unexcusedSessions: number;
  totalInvoicedEtb: number;
  totalPaidEtb: number;
  outstandingBalanceEtb: number;
  isPrimaryFinancialPayer: boolean;
  finance: {
    invoices: any[];
    payments: any[];
    totalInvoicedEtb: number;
    totalPaidEtb: number;
    outstandingBalanceEtb: number;
  };
}

const EMPTY_PROFILE: GuardianPortalProfile = {
  id: '',
  fullName: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  nationalIdNumber: '',
  addressSubcity: '',
  occupation: '',
  preferredChannel: 'EMAIL',
  relationshipType: 'LegalGuardian',
  username: '',
  accountStatus: '',
};

const EMPTY_WARD: GuardianWardItem = {
  linkId: '',
  studentId: '',
  studentCode: '',
  fullName: '',
  firstName: '',
  lastName: '',
  gender: '',
  lifecycleStatus: '',
  relationshipType: 'LegalGuardian',
  isPrimary: false,
  verificationStatus: 'Pending',
  academicAccess: false,
  financialAccess: false,
  notificationAccess: false,
  accessRestricted: true,
  academicYear: '',
  grade: '',
  section: '',
  stream: '',
  campus: 'MAFED Academy Main Campus',
  enrollments: [],
  enrolledSubjects: [],
  academicHistory: [],
  digitalIdCard: null,
  cumulativeAverage: null,
  averageLabel: 'Annual average',
  cohortRank: 'Verification Pending',
  cohortRankLabel: 'Verification Pending',
  attendance: [],
  attendancePct: 0,
  totalSessions: 0,
  presentSessions: 0,
  lateSessions: 0,
  excusedSessions: 0,
  unexcusedSessions: 0,
  totalInvoicedEtb: 0,
  totalPaidEtb: 0,
  outstandingBalanceEtb: 0,
  isPrimaryFinancialPayer: false,
  finance: {
    invoices: [],
    payments: [],
    totalInvoicedEtb: 0,
    totalPaidEtb: 0,
    outstandingBalanceEtb: 0,
  },
};

/** An admission application naming this guardian, not yet a registered student. */
export interface GuardianPendingApplication {
  applicationNumber: string;
  studentName: string | null;
  gradeLevel: string | null;
  status: string;
  submittedAt: string | null;
  updatedAt: string;
}

/** The child a guardian chose, kept for this browser tab so a reload shows the same child. */
const CHILD_KEY = 'mafed.guardian.selectedChild';
function readRememberedChild(): string {
  try {
    return typeof window === 'undefined' ? '' : window.sessionStorage.getItem(CHILD_KEY) || '';
  } catch {
    return '';
  }
}
function rememberChild(studentCode: string) {
  try {
    if (typeof window !== 'undefined') window.sessionStorage.setItem(CHILD_KEY, studentCode);
  } catch {
    /* storage unavailable: the selection lasts until reload */
  }
}

/** The guardian's children as the portal shows them. */
function toWards(json: any): GuardianWardItem[] {
  const rawWards: any[] = Array.isArray(json.wards) ? json.wards : [];
  return rawWards.map((w) => ({
    linkId: w.linkId,
    studentId: w.studentId,
    studentCode: w.studentCode,
    fullName: w.fullName,
    firstName: w.firstName || w.fullName?.split(' ')[0] || '',
    lastName: w.lastName || w.fullName?.split(' ').slice(1).join(' ') || '',
    gender: w.gender || '',
    lifecycleStatus: w.lifecycleStatus || 'Active',
    relationshipType: w.relationshipType || 'LegalGuardian',
    isPrimary: Boolean(w.isPrimary),
    verificationStatus: w.verificationStatus || 'Pending',
    academicAccess: Boolean(w.academicAccess),
    financialAccess: Boolean(w.financialAccess),
    notificationAccess: Boolean(w.notificationAccess),
    accessRestricted: Boolean(w.accessRestricted),
    remarks: w.remarks ?? null,
    rejectionReason: w.rejectionReason ?? null,
    legalDocumentFileId: w.legalDocumentFileId ?? null,
    academicYear: w.academicYear || '',
    grade: w.grade || 'Enrolled',
    section: w.section || 'Pending Placement',
    stream: w.stream || 'General Curriculum',
    campus: 'MAFED Academy Main Campus',
    enrollments: Array.isArray(w.enrollments) ? w.enrollments : [],
    enrolledSubjects: Array.isArray(w.enrolledSubjects) ? w.enrolledSubjects : [],
    academicHistory: Array.isArray(w.academicHistory) ? w.academicHistory : [],
    digitalIdCard: w.digitalIdCard || null,
    cumulativeAverage: w.cumulativeAverage ?? null,
    averageLabel: w.averageLabel || 'Annual average',
    cohortRank: w.cohortRankLabel || 'Awaiting Cohort Ranking',
    cohortRankLabel: w.cohortRankLabel || 'Awaiting Cohort Ranking',
    attendance: Array.isArray(w.attendance) ? w.attendance : [],
    attendancePct: w.attendanceSummary?.rate ?? 0,
    totalSessions: w.attendanceSummary?.total ?? 0,
    presentSessions: w.attendanceSummary?.present ?? 0,
    lateSessions: w.attendanceSummary?.late ?? 0,
    excusedSessions: w.attendanceSummary?.excused ?? 0,
    unexcusedSessions: w.attendanceSummary?.absent ?? 0,
    totalInvoicedEtb: w.finance?.totalInvoicedEtb ?? 0,
    totalPaidEtb: w.finance?.totalPaidEtb ?? 0,
    outstandingBalanceEtb: w.finance?.outstandingBalanceEtb ?? 0,
    isPrimaryFinancialPayer: Boolean(w.isPrimary),
    finance: w.finance || {
      invoices: [],
      payments: [],
      totalInvoicedEtb: 0,
      totalPaidEtb: 0,
      outstandingBalanceEtb: 0,
    },
  }));
}

const toAnnouncements = (json: any) =>
  (json.announcements || []).map((a: any) => ({
    id: a.id,
    title: a.title,
    content: String(a.content || a.bodySanitized || ''),
    category: a.category || 'Academic',
    publishedDate: a.publishedAt ? dayText(a.publishedAt) : '',
    authorName: 'MAFED Academy Directorate',
    isPinned: false,
  }));

function useParentStoreState(enabled = true) {
  // What the server sent with the page; the read below replaces it as always.
  const sent = useFirstAnswer<any>('/api/v1/parents/portal');
  const first = sent?.success ? sent : null;
  const [isLoading, setIsLoading] = useState(!first);
  const [profile, setProfile] = useState<GuardianPortalProfile>(EMPTY_PROFILE);
  const [wards, setWards] = useState<GuardianWardItem[]>(() => (first ? toWards(first) : []));
  const [selectedChildCode, setSelectedChildCode] = useState<string>(first?.activeWard?.studentCode ?? '');
  const [announcements, setAnnouncements] = useState<any[]>(() => (first ? toAnnouncements(first) : []));
  const [notifications, setNotifications] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [pendingApplications, setPendingApplications] = useState<GuardianPendingApplication[]>(Array.isArray(first?.pendingApplications) ? first.pendingApplications : []);

  // The first read takes the answer that was asked for while the page was opening; every later one asks again.
  const opened = useRef(false);
  const loadPortal = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const force = opened.current;
      opened.current = true;
      const res = await cachedJsonFetch<any>('/api/v1/parents/portal', { force });
      const json = res.ok ? res.data : null;
      announceDataLoad({ source: 'parent', failedSections: json?.success ? [] : ['Your children and their records'] });
      if (!json?.success) return;

      const g = json.guardian || {};
      setProfile({
        id: g.id || '',
        fullName: g.fullName || '',
        firstName: g.firstName || '',
        lastName: g.lastName || '',
        email: g.email || '',
        phone: g.phone || '',
        nationalIdNumber: g.nationalId || '',
        addressSubcity: g.address || '',
        addressCity: 'Addis Ababa',
        occupation: g.occupation || '',
        preferredChannel: g.preferredChannel || 'EMAIL',
        relationshipType: g.defaultRelationship || 'LegalGuardian',
        username: g.username || '',
        accountStatus: g.accountStatus || '',
        mustChangePassword: Boolean(g.mustChangePassword),
        verifiedAt: g.activatedAt || '',
      });

      setPendingApplications(Array.isArray(json.pendingApplications) ? json.pendingApplications : []);
      const mappedWards = toWards(json);

      setWards(mappedWards);
      setSelectedChildCode((prev) => {
        // Keep the child chosen earlier in this tab (also across a reload), if still one of the verified wards.
        const remembered = readRememberedChild() || prev;
        return remembered && mappedWards.some((w) => w.studentCode === remembered)
          ? remembered
          : json.activeWard?.studentCode || mappedWards[0]?.studentCode || '';
      });

      setAnnouncements(toAnnouncements(json));
      setNotifications(json.notifications || []);
      setRequests(
        (json.requests || []).map((req: any) => ({
          id: req.id,
          ticketNumber: req.ticketNumber || String(req.id).slice(0, 8).toUpperCase(),
          studentId: req.studentId || '',
          studentCode: req.details?.studentCode || '',
          studentName:
            mappedWards.find((w) => w.studentId === req.studentId || w.studentCode === req.details?.studentCode)
              ?.fullName || 'Linked Student',
          category: req.category || 'Academic Inquiry',
          priority: 'MEDIUM',
          subject: req.details?.subject || req.category || 'Service Request',
          description: req.details?.message || '',
          status: req.status || 'Submitted',
          assignedStaff: 'Registrar',
          submittedAt: req.createdAt || new Date().toISOString(),
          updatedAt: req.updatedAt || req.createdAt || new Date().toISOString(),
          comments: [
            ...(req.details?.message
              ? [
                {
                  id: `${req.id}-init`,
                  authorName: g.fullName || 'Guardian',
                  authorRole: 'Parent',
                  body: req.details.message,
                  createdAt: req.createdAt || new Date().toISOString(),
                },
              ]
              : []),
            ...(req.answer
              ? [
                {
                  id: `${req.id}-answer`,
                  authorName: 'Registrar',
                  authorRole: 'School',
                  body: req.answer,
                  createdAt: req.updatedAt || req.createdAt || new Date().toISOString(),
                },
              ]
              : []),
          ],
        })),
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void loadPortal(Boolean(first));
    return onDataRetry('parent', () => void loadPortal());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first load depends on it
  }, [loadPortal, enabled]);

  // Realtime subscription is registered once on sharedParentStore below (avoids double reloads).

  const selectChild = useCallback((studentCode: string) => {
    setSelectedChildCode(studentCode);
    rememberChild(studentCode);
  }, []);

  const activeWard: GuardianWardItem =
    wards.find((w) => w.studentCode === selectedChildCode) || wards[0] || EMPTY_WARD;

  const isAcademicAccessAllowed =
    activeWard.verificationStatus === 'Verified' && activeWard.academicAccess;
  const isFinancialAccessAllowed =
    activeWard.verificationStatus === 'Verified' && activeWard.financialAccess;
  const isNotificationAccessAllowed =
    activeWard.verificationStatus === 'Verified' && activeWard.notificationAccess;

  const activeAttendance = isAcademicAccessAllowed
    ? activeWard.attendance.map((a: any) => ({
      ...a,
      dayOfWeek: a.attendanceDate
        ? new Date(a.attendanceDate).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Africa/Addis_Ababa' })
        : '',
      sessionType: a.periodNo ? `Period ${a.periodNo}` : 'Daily register',
      // Real names from the server: the course of the register and the teacher assigned to it.
      subjectName: a.subjectName ?? null,
      subjectCode: a.subjectCode ?? null,
      instructorName: a.instructorName ?? null,
      recordedByTeacher: a.recordedByName ?? '',
      explanationSubmitted: Boolean(a.explanationSubmitted),
      explanationStatus: a.explanationStatus as string | undefined,
      explanationText: a.explanationText as string | undefined,
    }))
    : [];
  const activeResults = isAcademicAccessAllowed ? activeWard.academicHistory : [];
  const activeFeeObligations = isFinancialAccessAllowed
    ? activeWard.finance.invoices.map((o: any) => ({
      ...o,
      monthName: o.monthName || o.invoiceNumber || 'Tuition Invoice',
      dueDate: dayText(o.issuedAt),
      amountDueEtb: Number(o.amountDueEtb ?? o.totalAmountEtb ?? 0),
      amountAllocatedEtb: o.status === 'Paid' ? Number(o.totalAmountEtb ?? 0) : 0,
    }))
    : [];
  const activePayments = isFinancialAccessAllowed
    ? activeWard.finance.payments.map((p: any) => ({
      ...p,
      transactionReference: p.providerReference || p.id,
      periodLabel: p.receiptNumber || 'Tuition Settlement',
      amountEtb: Number(p.amount ?? p.amountEtb ?? 0),
      paymentMethod: p.provider || 'Bank / Digital',
      submittedAt: p.createdAt || new Date().toISOString(),
    }))
    : [];

  const updateProfile = useCallback(
    async (
      phone: string,
      _secondaryPhone: string,
      address: string,
      _house: string,
      preferredChannel: 'SMS' | 'EMAIL' | 'PORTAL',
      occupation?: string,
    ) => {
      const res = await fetch('/api/v1/parents/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          primaryPhone: phone,
          preferredChannel,
          ...(occupation !== undefined ? { occupation } : {}),
        }),
      });
      await loadPortal(true);
      return res.ok;
    },
    [loadPortal],
  );

  const requestChildLink = useCallback(
    async (
      studentCode: string,
      relationshipType: string,
      legalDocumentFileId?: string,
      remarks?: string,
    ) => {
      const res = await fetch('/api/v1/parents/link-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          studentCode: studentCode.trim(),
          relationshipType,
          legalDocumentFileId: legalDocumentFileId || undefined,
          verificationDocumentFileId: legalDocumentFileId || undefined,
          remarks: remarks || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        throw new Error(json?.error?.message || json?.message || 'Could not submit link request.');
      }
      await loadPortal(true);
      return json?.id || 'SUBMITTED';
    },
    [loadPortal],
  );

  const submitAbsenceExplanation = useCallback(
    /** One explanation per absence of that day; the teacher of each lesson reviews their own. */
    async (attendanceRecordIds: string[], reason: string, evidence?: File | null) => {
      const evidenceFileId = evidence ? (await uploadStudentFile(evidence)).id : undefined;
      try {
        for (const attendanceRecordId of attendanceRecordIds) {
          const res = await fetch('/api/v1/attendance/explanations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ attendanceRecordId, explanationText: reason, evidenceFileId }),
          });
          if (!res.ok) throw new Error(await extractApiError(res, 'Unable to submit the absence note.'));
        }
      } finally {
        await loadPortal(true); // also after a failure: the absences that were sent are marked
      }
    },
    [loadPortal],
  );

  const submitTuitionPaymentSlip = useCallback(
    async (
      _studentCode: string,
      periodLabel: string,
      amountEtb: number,
      transactionRef: string,
      slipFileId?: string,
    ) => {
      if (!activeWard.studentId) throw new Error('Select a linked child first.');
      const res = await fetch('/api/v1/parents/portal-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          actionType: 'PAYMENT_SLIP',
          studentId: activeWard.studentId,
          periodLabel,
          amountEtb,
          transactionRef,
          documentFileId: slipFileId,
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, 'Unable to submit the payment slip.'));
      await loadPortal(true);
    },
    [activeWard.studentId, loadPortal],
  );

  const createParentRequest = useCallback(
    async (
      studentCode: string,
      category: string,
      _priority: string,
      subject: string,
      description: string,
    ) => {
      const studentId = wards.find((w) => w.studentCode === studentCode)?.studentId;
      if (!studentId) throw new Error('Select a linked child first.');
      const res = await fetch('/api/v1/parents/portal-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          actionType: 'INQUIRY',
          studentId,
          subject: `${category}: ${subject}`,
          message: description,
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, 'Unable to submit the request.'));
      const json = await res.json().catch(() => null);
      await loadPortal(true);
      return json?.referenceId || 'SUBMITTED';
    },
    [wards, loadPortal],
  );

  /**
   * Parent inquiries are stored as school document requests, which have no comment thread,
   * so a reply is saved as a follow-up inquiry that references the original ticket.
   */
  const addParentRequestComment = useCallback(
    async (ticket: { id: string; ticketNumber: string; studentId?: string }, body: string) => {
      const studentId = ticket.studentId || activeWard.studentId;
      if (!studentId) throw new Error('Select a linked child first.');
      const res = await fetch('/api/v1/parents/portal-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          actionType: 'INQUIRY',
          studentId,
          subject: `Follow-up to ${ticket.ticketNumber}`,
          message: body,
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, 'Unable to send your reply.'));
      await loadPortal(true);
    },
    [activeWard.studentId, loadPortal],
  );

  const markNotificationAsRead = useCallback((id: string) => {
    setReadIds((prev) => new Set(prev).add(id));
  }, []);

  const markAllNotificationsAsRead = useCallback(() => {
    setReadIds(new Set(notifications.map((n) => n.id)));
  }, [notifications]);

  const mergedNotifications = notifications.map((n) => ({
    ...n,
    isRead: n.isRead || readIds.has(n.id),
  }));

  return {
    isLoading,
    profile,
    wards,
    pendingApplications,
    selectedChildCode,
    activeWard,
    activeAttendance,
    activeResults,
    activeFeeObligations,
    activePayments,
    requests,
    announcements,
    notifications: mergedNotifications,
    unreadNotificationsCount: mergedNotifications.filter((n) => !n.isRead).length,
    isAcademicAccessAllowed,
    isFinancialAccessAllowed,
    isNotificationAccessAllowed,
    selectChild,
    refreshPortal: () => loadPortal(false),
    revalidatePortal: () => loadPortal(true),
    updateProfile,
    submitAbsenceExplanation,
    submitTuitionPaymentSlip,
    createParentRequest,
    addParentRequestComment,
    requestChildLink,
    markNotificationAsRead,
    markAllNotificationsAsRead,
  };
}

// One store per role section (mounted by the parent layout); see shared-role-store.tsx.
const sharedParentStore = createSharedRoleStore(
  useParentStoreState,
  (store) => void store.revalidatePortal(),
  {
    domains: ['parents', 'students', 'results', 'registrar', 'academics', 'finance', 'notifications'],
    refresh: (store) => void store.revalidatePortal(),
  },
);
export const ParentStoreProvider = sharedParentStore.Provider;
export const useParentStore = sharedParentStore.useStore;
