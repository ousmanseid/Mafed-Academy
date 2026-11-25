'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useEffect, useCallback } from 'react';
import {
  ParentProfile,
  LinkedWard,
  WardAttendanceSession,
  WardSubjectResult,
  WardFeeObligation,
  WardPaymentRecord,
  ParentRequestTicket,
  ParentAnnouncement,
  ParentNotification,
} from './parent-data';

const STORAGE_PREFIX = 'mafed_parent_';

const EMPTY_PARENT_PROFILE: ParentProfile = {
  id: '',
  fullName: '',
  firstName: '',
  middleName: '',
  lastName: '',
  // Union-typed fields use neutral members; no fabricated identity data.
  relationshipType: 'Father',
  email: '',
  phone: '',
  secondaryPhone: '',
  nationalIdNumber: '',
  addressSubcity: '',
  addressWoreda: '',
  addressHouseNo: '',
  addressCity: '',
  occupation: '',
  employer: '',
  preferredChannel: 'SMS',
  verifiedAt: '',
};

/** Empty stand-in used when no ward is linked yet; all access flags stay denied. */
const EMPTY_LINKED_WARD: LinkedWard = {
  linkId: '',
  studentId: '',
  studentCode: '',
  fullName: '',
  firstName: '',
  lastName: '',
  gender: 'MALE',
  dateOfBirth: '',
  grade: '',
  section: '',
  stream: '',
  campus: '',
  homeroomTeacher: '',
  homeroomTeacherEmail: '',
  homeroomTeacherPhone: '',
  relationshipType: 'LegalGuardian',
  verificationStatus: 'Pending',
  academicAccess: false,
  financialAccess: false,
  notificationAccess: false,
  isPrimaryFinancialPayer: false,
  termGpa: 0,
  cohortRank: '',
  attendancePct: 0,
  totalSessions: 0,
  presentSessions: 0,
  lateSessions: 0,
  excusedSessions: 0,
  unexcusedSessions: 0,
  totalInvoicedEtb: 0,
  totalPaidEtb: 0,
  outstandingBalanceEtb: 0,
  pendingAssignmentsCount: 0,
};

function getStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setStored<T>(key: string, val: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(val));
  } catch {
    // quota exceeded or private mode
  }
}

export function useParentStore() {
  const [profile, setProfileState] = useState<ParentProfile>(() =>
    getStored('profile', EMPTY_PARENT_PROFILE)
  );

  const [wards, setWardsState] = useState<LinkedWard[]>(() =>
    getStored<LinkedWard[]>('wards', [])
  );

  const [selectedChildCode, setSelectedChildCodeState] = useState<string>(() =>
    getStored<string>('selected_child', '')
  );

  const [attendanceMap, setAttendanceMapState] = useState<Record<string, WardAttendanceSession[]>>(() =>
    getStored<Record<string, WardAttendanceSession[]>>('attendance_map', {})
  );

  const [resultsMap, setResultsMapState] = useState<Record<string, WardSubjectResult[]>>(() =>
    getStored<Record<string, WardSubjectResult[]>>('results_map', {})
  );

  const [feesMap, setFeesMapState] = useState<Record<string, WardFeeObligation[]>>(() =>
    getStored<Record<string, WardFeeObligation[]>>('fees_map', {})
  );

  const [paymentsMap, setPaymentsMapState] = useState<Record<string, WardPaymentRecord[]>>(() =>
    getStored<Record<string, WardPaymentRecord[]>>('payments_map', {})
  );

  const [requests, setRequestsState] = useState<ParentRequestTicket[]>(() =>
    getStored<ParentRequestTicket[]>('requests', [])
  );

  const [announcements] = useState<ParentAnnouncement[]>([]);

  const [notifications, setNotificationsState] = useState<ParentNotification[]>(() =>
    getStored<ParentNotification[]>('notifications', [])
  );

  // Synced Setters
  const setProfile = useCallback((updater: (prev: ParentProfile) => ParentProfile) => {
    setProfileState((prev) => {
      const next = updater(prev);
      setStored('profile', next);
      return next;
    });
  }, []);

  const setWards = useCallback((updater: (prev: LinkedWard[]) => LinkedWard[]) => {
    setWardsState((prev) => {
      const next = updater(prev);
      setStored('wards', next);
      return next;
    });
  }, []);

  const setAttendanceMap = useCallback((updater: (prev: Record<string, WardAttendanceSession[]>) => Record<string, WardAttendanceSession[]>) => {
    setAttendanceMapState((prev) => {
      const next = updater(prev);
      setStored('attendance_map', next);
      return next;
    });
  }, []);

  const setFeesMap = useCallback((updater: (prev: Record<string, WardFeeObligation[]>) => Record<string, WardFeeObligation[]>) => {
    setFeesMapState((prev) => {
      const next = updater(prev);
      setStored('fees_map', next);
      return next;
    });
  }, []);

  const setPaymentsMap = useCallback((updater: (prev: Record<string, WardPaymentRecord[]>) => Record<string, WardPaymentRecord[]>) => {
    setPaymentsMapState((prev) => {
      const next = updater(prev);
      setStored('payments_map', next);
      return next;
    });
  }, []);

  const setRequests = useCallback((updater: (prev: ParentRequestTicket[]) => ParentRequestTicket[]) => {
    setRequestsState((prev) => {
      const next = updater(prev);
      setStored('requests', next);
      return next;
    });
  }, []);

  const setNotifications = useCallback((updater: (prev: ParentNotification[]) => ParentNotification[]) => {
    setNotificationsState((prev) => {
      const next = updater(prev);
      setStored('notifications', next);
      return next;
    });
  }, []);

  // Active Ward Selection
  const selectChild = useCallback((studentCode: string) => {
    setSelectedChildCodeState(studentCode);
    setStored('selected_child', studentCode);
  }, []);

  const activeWard: LinkedWard =
    wards.find((w) => w.studentCode === selectedChildCode) || wards[0] || EMPTY_LINKED_WARD;

  const activeAttendance = attendanceMap[activeWard.studentCode] || [];
  const activeResults = resultsMap[activeWard.studentCode] || [];
  const activeFeeObligations = feesMap[activeWard.studentCode] || [];
  const activePayments = paymentsMap[activeWard.studentCode] || [];

  // Security Check: IC-04 Access Constraints
  const isAcademicAccessAllowed = activeWard.verificationStatus === 'Verified' && activeWard.academicAccess;
  const isFinancialAccessAllowed = activeWard.verificationStatus === 'Verified' && activeWard.financialAccess;
  const isNotificationAccessAllowed = activeWard.verificationStatus === 'Verified' && activeWard.notificationAccess;

  // 1. Update Parent Profile
  const updateProfile = useCallback(
    (phone: string, secondaryPhone: string, addressSubcity: string, addressHouseNo: string, preferredChannel: 'SMS' | 'EMAIL' | 'BOTH') => {
      setProfile((prev) => ({
        ...prev,
        phone,
        secondaryPhone,
        addressSubcity,
        addressHouseNo,
        preferredChannel,
      }));
    },
    [setProfile]
  );

  // 2. Submit Absence Explanation on Behalf of Ward
  const submitAbsenceExplanation = useCallback(
    (studentCode: string, attendanceDate: string, reason: string, evidenceFileName?: string) => {
      setAttendanceMap((prev) => {
        const currentList = prev[studentCode] || [];
        const updated = currentList.map((item) =>
          item.attendanceDate === attendanceDate
            ? {
                ...item,
                explanationSubmitted: true,
                explanationText: reason,
                explanationStatus: 'Under Review' as const,
                explanationDate: new Date().toISOString().split('T')[0],
                evidenceFileName,
              }
            : item
        );
        return { ...prev, [studentCode]: updated };
      });

      setNotifications((prev) => [
        {
          id: `pn-${Date.now()}`,
          title: 'Absence Explanation Submitted',
          message: `Official note submitted for ${activeWard.fullName} (${attendanceDate}). Forwarded to Registrar and Homeroom Supervisor.`,
          category: 'ATTENDANCE',
          studentCode,
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/parent/attendance',
        },
        ...prev,
      ]);
    },
    [activeWard.fullName, setAttendanceMap, setNotifications]
  );

  // 3. Submit Tuition Deposit Slip
  const submitTuitionPaymentSlip = useCallback(
    (studentCode: string, periodLabel: string, amountEtb: number, transactionRef: string, slipFileName: string) => {
      const newPayment: WardPaymentRecord = {
        id: `pay-${Date.now()}`,
        studentCode,
        transactionReference: transactionRef,
        periodLabel,
        amountEtb,
        paymentMethod: 'Bank Transfer (Deposit Slip)',
        status: 'Pending Verification',
        submittedAt: new Date().toISOString(),
        slipFileName,
      };

      setPaymentsMap((prev) => ({
        ...prev,
        [studentCode]: [newPayment, ...(prev[studentCode] || [])],
      }));

      // Update ward pending amount or obligations
      setFeesMap((prev) => {
        const list = prev[studentCode] || [];
        const updated = list.map((item) =>
          item.monthName.includes(periodLabel) || periodLabel.includes(item.monthName)
            ? { ...item, status: 'PendingVerification' as const }
            : item
        );
        return { ...prev, [studentCode]: updated };
      });

      setNotifications((prev) => [
        {
          id: `pn-${Date.now()}`,
          title: 'Deposit Slip Submitted for Reconciliation',
          message: `Deposit slip ${transactionRef} (${amountEtb.toLocaleString()} ETB for ${activeWard.fullName}) uploaded. Awaiting Bursar verification.`,
          category: 'FINANCE',
          studentCode,
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/parent/finance',
        },
        ...prev,
      ]);
    },
    [activeWard.fullName, setFeesMap, setPaymentsMap, setNotifications]
  );

  // 4. Create Parent Request / Teacher Consultation
  const createParentRequest = useCallback(
    (studentCode: string, category: ParentRequestTicket['category'], priority: ParentRequestTicket['priority'], subject: string, description: string) => {
      const ticketNumber = `PR-2026-${Math.floor(1000 + Math.random() * 9000)}`;
      const assignedStaff =
        category === 'Teacher Conference'
          ? `${activeWard.homeroomTeacher} · Homeroom Supervisor`
          : category === 'Fee Clarification'
          ? 'Finance & Bursar Office'
          : category === 'Attendance Notice'
          ? 'Discipline & Attendance Office'
          : 'Registrar Office';

      const newTicket: ParentRequestTicket = {
        id: `pr-${Date.now()}`,
        ticketNumber,
        studentCode,
        studentName: activeWard.fullName,
        category,
        priority,
        subject,
        description,
        status: 'Submitted',
        assignedStaff,
        submittedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        comments: [
          {
            id: `c-${Date.now()}`,
            authorName: profile.fullName,
            authorRole: 'Parent',
            body: description,
            createdAt: new Date().toISOString(),
          },
        ],
      };

      setRequests((prev) => [newTicket, ...prev]);

      setNotifications((prev) => [
        {
          id: `pn-${Date.now()}`,
          title: 'Parent Inquiry Logged',
          message: `Ticket ${ticketNumber} ("${subject}") has been assigned to ${assignedStaff}.`,
          category: 'MEETING',
          studentCode,
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/parent/requests',
        },
        ...prev,
      ]);

      return ticketNumber;
    },
    [activeWard.fullName, activeWard.homeroomTeacher, profile.fullName, setRequests, setNotifications]
  );

  // 5. Add Comment to Request Thread
  const addParentRequestComment = useCallback(
    (ticketId: string, body: string) => {
      setRequests((prev) =>
        prev.map((req) =>
          req.id === ticketId
            ? {
                ...req,
                updatedAt: new Date().toISOString(),
                comments: [
                  ...req.comments,
                  {
                    id: `c-${Date.now()}`,
                    authorName: profile.fullName,
                    authorRole: 'Parent',
                    body,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : req
        )
      );
    },
    [profile.fullName, setRequests]
  );

  // 6. Request Child Linking (IC-03 & IC-04 verification workflow)
  const requestChildLink = useCallback(
    (studentCode: string, studentFullName: string, relationshipType: 'Father' | 'Mother' | 'LegalGuardian', documentFileName: string) => {
      const linkId = `link-${Date.now()}`;
      const newWard: LinkedWard = {
        linkId,
        // ZERO-MOCK: only caller-supplied values are used; unknown record
        // fields stay blank until the Registrar service hydrates them.
        studentId: '',
        studentCode,
        fullName: studentFullName,
        firstName: studentFullName.split(' ')[0] || '',
        lastName: studentFullName.split(' ').slice(1).join(' '),
        gender: 'MALE', // neutral placeholder for the required union; not a real record value
        dateOfBirth: '',
        grade: '',
        section: '',
        stream: '',
        campus: '',
        homeroomTeacher: '',
        homeroomTeacherEmail: '',
        homeroomTeacherPhone: '',
        relationshipType,
        verificationStatus: 'Pending',
        academicAccess: false,
        financialAccess: false,
        notificationAccess: false,
        isPrimaryFinancialPayer: false,
        termGpa: 0,
        cohortRank: 'Verification Pending',
        attendancePct: 0,
        totalSessions: 0,
        presentSessions: 0,
        lateSessions: 0,
        excusedSessions: 0,
        unexcusedSessions: 0,
        totalInvoicedEtb: 0,
        totalPaidEtb: 0,
        outstandingBalanceEtb: 0,
        pendingAssignmentsCount: 0,
      };

      setWards((prev) => [...prev, newWard]);

      setNotifications((prev) => [
        {
          id: `pn-${Date.now()}`,
          title: 'Guardianship Linking Request Submitted',
          message: `Link request for ${studentFullName} (${studentCode}) received with attachment ${documentFileName}. Awaiting Registrar verification.`,
          category: 'LINK',
          studentCode,
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/parent/children',
        },
        ...prev,
      ]);

      return linkId;
    },
    [setWards, setNotifications]
  );

  // 7. Notification actions
  const markNotificationAsRead = useCallback(
    (id: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
    },
    [setNotifications]
  );

  const markAllNotificationsAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, [setNotifications]);

  const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;

  return {
    profile,
    wards,
    selectedChildCode,
    activeWard,
    activeAttendance,
    activeResults,
    activeFeeObligations,
    activePayments,
    requests,
    announcements,
    notifications,
    unreadNotificationsCount,
    // Permissions
    isAcademicAccessAllowed,
    isFinancialAccessAllowed,
    isNotificationAccessAllowed,
    // Actions
    selectChild,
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
