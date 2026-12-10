'use client';

import { useState, useEffect, useCallback } from 'react';
import { createSharedRoleStore } from './shared-role-store';
import {
  StudentProfile,
  TimetablePeriod,
  AttendanceRecordItem,
  AssignmentItem,
  ExaminationScheduleItem,
  PublishedResultItem,
  MonthlyFeeObligation,
  PaymentTransaction,
  StudentAnnouncementItem,
  StudentNotificationItem,
  ServiceRequestItem,
  EMPTY_STUDENT_PROFILE,
} from './student-data';

const STORAGE_KEY_PREFIX = 'mafed_student_';

export function clearAllStudentState(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove = [
      'profile',
      'timetable',
      'attendance',
      'assignments',
      'examinations',
      'results',
      'fee_obligations',
      'payments',
      'announcements',
      'notifications',
      'requests',
      'prior_academic_transcripts',
      'enrolled_subjects',
      'active_student_identifier',
    ];
    keysToRemove.forEach((key) => {
      localStorage.removeItem(STORAGE_KEY_PREFIX + key);
    });
  } catch {
    // Storage unavailable
  }
}

function getStored<T>(_key: string, fallback: T): T {
  return fallback;
}

function setStored<T>(_key: string, _value: T): void {
  // Persisted only in the PostgreSQL database via authenticated API endpoints.
}

function getInitialProfile(): StudentProfile {
  return EMPTY_STUDENT_PROFILE;
}

function useStudentStoreState(enabled = true) {
  const [profile, setProfileState] = useState<StudentProfile>(getInitialProfile);
  const [timetable, setTimetableState] = useState<TimetablePeriod[]>(() =>
    getStored('timetable', [])
  );
  const [attendance, setAttendanceState] = useState<AttendanceRecordItem[]>(() =>
    getStored('attendance', [])
  );
  const [assignments, setAssignmentsState] = useState<AssignmentItem[]>(() =>
    getStored('assignments', [])
  );
  const [examinations, setExaminationsState] = useState<ExaminationScheduleItem[]>(() =>
    getStored('examinations', [])
  );
  const [results, setResultsState] = useState<PublishedResultItem[]>(() =>
    getStored('results', [])
  );
  const [feeObligations, setFeeObligationsState] = useState<MonthlyFeeObligation[]>(() =>
    getStored('fee_obligations', [])
  );
  const [payments, setPaymentsState] = useState<PaymentTransaction[]>(() =>
    getStored('payments', [])
  );
  const [announcements, setAnnouncementsState] = useState<StudentAnnouncementItem[]>(() =>
    getStored('announcements', [])
  );
  const [notifications, setNotificationsState] = useState<StudentNotificationItem[]>(() =>
    getStored('notifications', [])
  );
  const [requests, setRequestsState] = useState<ServiceRequestItem[]>(() =>
    getStored('requests', [])
  );
  const [priorAcademicTranscripts, setPriorAcademicTranscriptsState] = useState<any[]>(() =>
    getStored('prior_academic_transcripts', [])
  );
  const [academicHistory, setAcademicHistory] = useState<any[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [guardians, setGuardians] = useState<any[]>([]);
  const [enrolledSubjects, setEnrolledSubjectsState] = useState<any[]>(() =>
    getStored('enrolled_subjects', [])
  );
  const [historicalCourses, setHistoricalCourses] = useState<any[]>([]);
  const [currentAcademicYear, setCurrentAcademicYear] = useState<any | null>(null);
  const [digitalIdCard, setDigitalIdCard] = useState<any | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [feeTotals, setFeeTotals] = useState<{ outstandingEtb: number; paidEtb: number } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  // Authenticated Student Session & Live PostgreSQL Synchronization
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    let active = true;
    clearAllStudentState();
    setIsLoading(true);

    const fetchMyStudentProfile = () =>
      fetch('/api/v1/students/me', {
        cache: 'no-store',
        credentials: 'include',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!active || !json?.success) return;
          const payload = json.data || json;
          const profilePayload = json.profile || payload.profile || json.student;
          if (profilePayload) {
            setProfileState((prev) => ({
              ...prev,
              ...profilePayload,
              studentIdNumber: profilePayload.studentCode || profilePayload.studentIdNumber || prev.studentIdNumber,
              cardSerial: profilePayload.cardSerial || payload.digitalIdCard?.cardSerial || prev.cardSerial,
              accountManagementMode: profilePayload.accountManagementMode || prev.accountManagementMode || 'Guardian',
            }));
            setMustChangePassword(Boolean(profilePayload.mustChangePassword));
          }
          const attendanceList = json.attendance || payload.attendance;
          if (Array.isArray(attendanceList)) setAttendanceState(attendanceList);

          const resultsList = json.results || payload.results || payload.publishedResults;
          if (Array.isArray(resultsList)) setResultsState(resultsList);

          const subjectsList = json.enrolledSubjects || payload.enrolledSubjects;
          if (Array.isArray(subjectsList)) setEnrolledSubjectsState(subjectsList);

          const historicalList = json.historicalCourses || payload.historicalCourses;
          if (Array.isArray(historicalList)) setHistoricalCourses(historicalList);
          if (payload.currentAcademicYear !== undefined) setCurrentAcademicYear(payload.currentAcademicYear);

          const enrollmentList = json.enrollments || payload.enrollments;
          if (Array.isArray(enrollmentList)) setEnrollments(enrollmentList);

          const guardianList = json.guardians || payload.guardians;
          if (Array.isArray(guardianList)) setGuardians(guardianList);

          const historyList = json.academicHistory || payload.academicHistory;
          if (Array.isArray(historyList)) setAcademicHistory(historyList);

          const transcripts = json.priorAcademicTranscripts || payload.academicRecords;
          if (Array.isArray(transcripts)) setPriorAcademicTranscriptsState(transcripts);

          if (payload.digitalIdCard !== undefined) setDigitalIdCard(payload.digitalIdCard);

          const obligations = json.feeObligations || payload.finance?.invoices;
          if (Array.isArray(obligations)) {
            // The API returns invoices ({ invoiceNumber, totalAmountEtb, status, issuedAt }); map them to
            // the obligation rows the finance views read so amounts are never undefined.
            setFeeObligationsState(
              obligations.map((o: any, idx: number): MonthlyFeeObligation => {
                if (typeof o?.amountDueEtb === 'number') return o;
                const total = Number(o?.totalAmountEtb ?? 0);
                const status = String(o?.status || 'Outstanding');
                const paid = status === 'Paid';
                // Paid / outstanding come from the invoice's period obligations when the API sends them, so the
                // balance matches the fees page (partial payments and exemptions included).
                const remaining = typeof o?.remainingEtb === 'number' ? o.remainingEtb : null;
                const allocated = typeof o?.amountPaidEtb === 'number' ? o.amountPaidEtb : paid ? total : 0;
                return {
                  periodNo: idx + 1,
                  periodLabel: o?.invoiceNumber || `Invoice ${idx + 1}`,
                  dueDate: o?.dueDate || o?.issuedAt || '',
                  amountDueEtb: remaining !== null ? Math.round((allocated + remaining) * 100) / 100 : total,
                  amountAllocatedEtb: allocated,
                  status: (['Paid', 'Unpaid', 'PartiallyPaid', 'Upcoming', 'PendingVerification', 'Outstanding'].includes(status)
                    ? status
                    : paid ? 'Paid' : 'Outstanding') as MonthlyFeeObligation['status'],
                };
              }),
            );
          }

          const payList = json.payments || payload.finance?.payments;
          if (Array.isArray(payList)) setPaymentsState(payList);

          setIsLoaded(true);
        })
        .catch(() => {});

    // Fee totals come from the same API as the Fees & Payments page (every invoice of the student, paid and
    // outstanding computed by the server), so the dashboard balance always matches that page.
    const fetchFeeTotals = () =>
      fetch('/api/v1/finance/chapa/invoices', { credentials: 'include', cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((body) => {
          if (!active || !body) return;
          const payload = body && typeof body === 'object' && 'data' in body && !('invoices' in body) ? body.data : body;
          const invoices = Array.isArray(payload?.invoices) ? payload.invoices : null;
          if (!invoices) return;
          const sum = (pick: (i: any) => number) => Math.round(invoices.reduce((t: number, i: any) => t + (Number(pick(i)) || 0), 0) * 100) / 100;
          setFeeTotals({ outstandingEtb: sum((i) => i.remainingEtb), paidEtb: sum((i) => i.amountPaidEtb) });
        })
        .catch(() => {});

    fetchMyStudentProfile().finally(() => {
      if (active) setIsLoading(false);
    });
    void fetchFeeTotals();

    const syncInterval = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void fetchMyStudentProfile();
        void fetchFeeTotals();
      }
    }, 60000);
    return () => {
      active = false;
      window.clearInterval(syncInterval);
    };
  }, [enabled]);

  // Sync to localStorage
  const setProfile = useCallback((updater: (prev: StudentProfile) => StudentProfile) => {
    setProfileState((prev) => {
      const next = updater(prev);
      setStored('profile', next);
      return next;
    });
  }, []);

  const setAttendance = useCallback((updater: (prev: AttendanceRecordItem[]) => AttendanceRecordItem[]) => {
    setAttendanceState((prev) => {
      const next = updater(prev);
      setStored('attendance', next);
      return next;
    });
  }, []);

  const setAssignments = useCallback((updater: (prev: AssignmentItem[]) => AssignmentItem[]) => {
    setAssignmentsState((prev) => {
      const next = updater(prev);
      setStored('assignments', next);
      return next;
    });
  }, []);

  const setResults = useCallback((updater: (prev: PublishedResultItem[]) => PublishedResultItem[]) => {
    setResultsState((prev) => {
      const next = updater(prev);
      setStored('results', next);
      return next;
    });
  }, []);

  const setFeeObligations = useCallback((updater: (prev: MonthlyFeeObligation[]) => MonthlyFeeObligation[]) => {
    setFeeObligationsState((prev) => {
      const next = updater(prev);
      setStored('fee_obligations', next);
      return next;
    });
  }, []);

  const setPayments = useCallback((updater: (prev: PaymentTransaction[]) => PaymentTransaction[]) => {
    setPaymentsState((prev) => {
      const next = updater(prev);
      setStored('payments', next);
      return next;
    });
  }, []);

  const setNotifications = useCallback((updater: (prev: StudentNotificationItem[]) => StudentNotificationItem[]) => {
    setNotificationsState((prev) => {
      const next = updater(prev);
      setStored('notifications', next);
      return next;
    });
  }, []);

  const setRequests = useCallback((updater: (prev: ServiceRequestItem[]) => ServiceRequestItem[]) => {
    setRequestsState((prev) => {
      const next = updater(prev);
      setStored('requests', next);
      return next;
    });
  }, []);

  // 1. Update Contact Information (Allowed fields only: phone, address)
  const updateContactInfo = useCallback(
    (phone: string, addressSubcity: string, addressCity: string) => {
      setProfile((prev) => ({
        ...prev,
        phone,
        addressSubcity,
        addressCity,
      }));
    },
    [setProfile]
  );

  // 2. Submit Absence Explanation
  const submitAbsenceExplanation = useCallback(
    (attendanceId: string, explanationText: string, evidenceFileName?: string) => {
      const now = new Date().toISOString().split('T')[0] as string;
      setAttendance((prev) =>
        prev.map((item) =>
          item.id === attendanceId
            ? {
                ...item,
                explanationSubmitted: true,
                explanationText,
                explanationStatus: 'Under Review',
                explanationDate: now,
                evidenceFileName,
              }
            : item
        )
      );

      // Add a notification confirmation
      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Absence Explanation Submitted',
          message: `Your explanation for ${now} has been delivered to the Registrar for review.`,
          category: 'ATTENDANCE',
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/student/attendance',
        },
        ...prev,
      ]);
    },
    [setAttendance, setNotifications]
  );

  // 3. Submit Assignment
  const submitAssignment = useCallback(
    (assignmentId: string, fileName: string, fileSize: string, notes?: string) => {
      const nowIso = new Date().toISOString();
      const assignment = assignments.find((a) => a.id === assignmentId);
      const isLate = assignment ? new Date(nowIso) > new Date(assignment.dueDate) : false;
      const currentVersion = assignment?.submission?.versionNo || 0;

      setAssignments((prev) =>
        prev.map((item) =>
          item.id === assignmentId
            ? {
                ...item,
                submission: {
                  versionNo: currentVersion + 1,
                  submittedAt: nowIso,
                  isLate,
                  fileName,
                  fileSize,
                  notes,
                  status: 'Submitted',
                },
              }
            : item
        )
      );

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Assignment Submitted',
          message: `Successfully uploaded ${fileName} for ${assignment?.subjectName || 'coursework'} (Version ${currentVersion + 1}${isLate ? ' - Marked Late' : ''}).`,
          category: 'ASSIGNMENT',
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/student/assignments',
        },
        ...prev,
      ]);
    },
    [assignments, setAssignments, setNotifications]
  );

  // 4. Request Result Correction (Appeal)
  const submitResultCorrectionRequest = useCallback(
    (subjectName: string, subjectCode: string, reason: string) => {
      const ticketNumber = `TKT-${Math.floor(1000 + Math.random() * 9000)}`;
      setRequests((prev) => [
        {
          id: `req-${Date.now()}`,
          ticketNumber,
          category: 'Academic Inquiry',
          priority: 'MEDIUM',
          subject: `Result Review Appeal: ${subjectName} (${subjectCode})`,
          description: reason,
          status: 'Submitted',
          assignedOffice: 'Academic Dept Head · Moderation Committee',
          submittedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          comments: [
            {
              id: `c-${Date.now()}`,
              authorName: profile.fullName,
              authorRole: 'Student',
              body: reason,
              createdAt: new Date().toISOString(),
            },
          ],
        },
        ...prev,
      ]);

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Grade Review Request Lodged',
          message: `Appeal for ${subjectName} submitted under ticket ${ticketNumber}.`,
          category: 'RESULT',
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/student/requests',
        },
        ...prev,
      ]);
    },
    [profile.fullName, setRequests, setNotifications]
  );

  // 6. Create Service Request Ticket
  const createServiceRequest = useCallback(
    (category: ServiceRequestItem['category'], priority: ServiceRequestItem['priority'], subject: string, description: string) => {
      const ticketNumber = `REQ-2026-${Math.floor(1000 + Math.random() * 9000)}`;
      const assignedOffice =
        category === 'Academic Inquiry'
          ? 'Academic Directorate'
          : category === 'Attendance Correction'
          ? 'Discipline & Attendance Office'
          : category === 'Document Request'
          ? 'Registrar Office'
          : category === 'Fee Clarification'
          ? 'Finance & Bursar Office'
          : 'General Student Services';

      const newRequest: ServiceRequestItem = {
        id: `req-${Date.now()}`,
        ticketNumber,
        category,
        priority,
        subject,
        description,
        status: 'Submitted',
        assignedOffice,
        submittedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        comments: [
          {
            id: `c-${Date.now()}`,
            authorName: profile.fullName,
            authorRole: 'Student',
            body: description,
            createdAt: new Date().toISOString(),
          },
        ],
      };

      setRequests((prev) => [newRequest, ...prev]);

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Service Request Created',
          message: `Your request "${subject}" was logged under ${ticketNumber}.`,
          category: 'SERVICE',
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/student/requests',
        },
        ...prev,
      ]);

      return ticketNumber;
    },
    [profile.fullName, setRequests, setNotifications]
  );

  // 7. Add Comment to Service Request
  const addRequestComment = useCallback(
    (requestId: string, body: string) => {
      setRequests((prev) =>
        prev.map((req) =>
          req.id === requestId
            ? {
                ...req,
                updatedAt: new Date().toISOString(),
                comments: [
                  ...req.comments,
                  {
                    id: `c-${Date.now()}`,
                    authorName: profile.fullName,
                    authorRole: 'Student',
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

  // 8. Notifications read tracking
  const markNotificationAsRead = useCallback(
    (notificationId: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
      );
    },
    [setNotifications]
  );

  const markAllNotificationsAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, [setNotifications]);

  // Derived statistics (calculated strictly from database items)
  const totalAttendanceSessions = attendance.length;
  const presentSessions = attendance.filter((a) => a.status === 'Present').length;
  const attendanceRate = totalAttendanceSessions > 0 ? (presentSessions / totalAttendanceSessions) * 100 : 0;

  const pendingAssignments = assignments.filter((a) => !a.submission || a.submission.status === 'ResubmissionRequested');
  const nextAssignmentDue = pendingAssignments.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())[0];

  const totalInvoicedEtb = feeObligations.reduce((sum, o) => sum + o.amountDueEtb, 0);
  const totalPaidEtb = feeTotals?.paidEtb ?? feeObligations.reduce((sum, o) => sum + o.amountAllocatedEtb, 0);
  const outstandingBalanceEtb = feeTotals?.outstandingEtb ?? totalInvoicedEtb - feeObligations.reduce((sum, o) => sum + o.amountAllocatedEtb, 0);

  const latestPublishedResult = results[0];
  const latestHistoryGroup = academicHistory[0];
  const overallAveragePct =
    latestHistoryGroup?.annual?.average ??
    latestHistoryGroup?.semester2?.average ??
    latestHistoryGroup?.semester1?.average ??
    (results.length > 0
      ? Math.round(
          (results.reduce((sum, r: any) => sum + Number(r.percentage ?? r.finalScore ?? r.totalScore ?? 0), 0) /
            results.length) *
            10,
        ) / 10
      : 0);

  const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;

  return {
    isLoading,
    isLoaded,
    profile,
    timetable,
    attendance,
    assignments,
    examinations,
    results,
    feeObligations,
    payments,
    announcements,
    notifications,
    requests,
    priorAcademicTranscripts,
    academicHistory,
    enrollments,
    guardians,
    enrolledSubjects,
    historicalCourses,
    currentAcademicYear,
    digitalIdCard,
    mustChangePassword,
    // Actions
    updateContactInfo,
    submitAbsenceExplanation,
    submitAssignment,
    submitResultCorrectionRequest,
    createServiceRequest,
    addRequestComment,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    // Calculated statistics
    totalAttendanceSessions,
    presentSessions,
    attendanceRate,
    nextAssignmentDue,
    pendingAssignmentsCount: pendingAssignments.length,
    outstandingBalanceEtb,
    totalPaidEtb,
    totalInvoicedEtb,
    feeTotalsLoaded: feeTotals !== null,
    latestPublishedResult,
    overallAveragePct,
    unreadNotificationsCount,
  };
}

// One store per role section (mounted by the student layout); see shared-role-store.tsx. Freshness inside
// the section comes from the store's own 60 s visible-tab sync, so navigation does not force a reload.
const sharedStudentStore = createSharedRoleStore(useStudentStoreState, () => undefined);
export const StudentStoreProvider = sharedStudentStore.Provider;
export const useStudentStore = sharedStudentStore.useStore;
