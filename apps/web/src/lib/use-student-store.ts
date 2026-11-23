'use client';

import { useState, useEffect, useCallback } from 'react';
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

function getStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const item = localStorage.getItem(STORAGE_KEY_PREFIX + key);
    return item ? JSON.parse(item) : fallback;
  } catch {
    return fallback;
  }
}

function setStored<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + key, JSON.stringify(value));
  } catch {
    // quota exceeded or private mode
  }
}

function getInitialProfile(): StudentProfile {
  if (typeof window === 'undefined') return EMPTY_STUDENT_PROFILE;
  try {
    const sessionStr = localStorage.getItem('mafed_user_session');
    if (sessionStr) {
      const session = JSON.parse(sessionStr);
      if (session && (session.actorCode === 'ACT_11' || session.actorCode === 'act_11')) {
        const stored = localStorage.getItem(STORAGE_KEY_PREFIX + 'profile');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (
            parsed &&
            ((session.studentId && parsed.studentIdNumber === session.studentId) ||
              (session.username && parsed.email?.includes(session.username)) ||
              (session.name && parsed.fullName === session.name))
          ) {
            return parsed;
          }
        }
        const name = session.name || 'Student';
        const parts = name.trim().split(/\s+/);
        const firstName = parts[0] || 'Student';
        const middleName = parts.length > 2 ? parts[1] : '';
        const lastName = parts.length > 1 ? parts[parts.length - 1] : '';
        const studentId = session.studentId || '';
        const cleanSeq = studentId.replace(/[^0-9]/g, '').slice(-4) || '0000';
        const grade = session.grade || 'Grade 10';
        const section = session.section || 'Section 10-A';
        const stream =
          grade.includes('11') || grade.includes('12')
            ? 'Natural Science STEM Stream'
            : 'Foundation Secondary Stream';

        return {
          id: session.id || 'stu-session',
          studentIdNumber: studentId,
          cardSerial: `MAF-2026-${cleanSeq}`,
          qrTokenHash: `MAF-2026-SECURE-${studentId || 'SCHOLAR'}`,
          fullName: name,
          firstName,
          middleName,
          lastName,
          gender: 'MALE',
          dateOfBirth: '',
          email: session.email || `${session.username || 'student'}@student.mafed.edu.et`,
          phone: '',
          addressSubcity: '',
          addressCity: '',
          grade,
          section,
          stream,
          academicYear: session.academicYear || '2026/2027 (2017 E.C.)',
          term: 'Semester I',
          enrollmentStatus: 'Active',
          campus: 'Bole Bulbula Campus (HQ)',
          homeroomTeacher: '',
          homeroomTeacherEmail: '',
          guardianName: '',
          guardianPhone: '',
          guardianEmail: session.email || '',
          guardianRelation: 'Guardian / Parent',
        };
      }
    }
  } catch {}
  return EMPTY_STUDENT_PROFILE;
}

export function useStudentStore() {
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
  const [enrolledSubjects, setEnrolledSubjectsState] = useState<any[]>(() =>
    getStored('enrolled_subjects', [])
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  // Authenticated Student Session & Live Database Data Synchronization
  useEffect(() => {
    let syncInterval: number | undefined;
    if (typeof window === 'undefined') return;
    try {
      const sessionStr = localStorage.getItem('mafed_user_session');
      if (!sessionStr) return;

      const session = JSON.parse(sessionStr);
      if (!session || (session.actorCode !== 'ACT_11' && session.actorCode !== 'act_11')) return;

      const activeIdentifier = session.username || session.studentId || session.id;
      const lastActiveIdentifier = localStorage.getItem(STORAGE_KEY_PREFIX + 'active_student_identifier');

      // Account Switch Isolation: If a different student is logging in, purge old student cache immediately
      if (lastActiveIdentifier && lastActiveIdentifier !== activeIdentifier) {
        clearAllStudentState();
      }
      localStorage.setItem(STORAGE_KEY_PREFIX + 'active_student_identifier', activeIdentifier);

      // Fetch authentic, live student database record
      setIsLoading(true);
      fetch(`/api/v1/students/me?identifier=${encodeURIComponent(activeIdentifier)}`, {
        headers: {
          'x-user-id': session.id || '',
          'x-user-username': session.username || '',
          'x-user-actor': session.actorCode || 'ACT_11',
          'x-student-id': session.studentId || '',
        },
      })
        .then((res) => res.json())
        .then((json) => {
          if (json.success && json.data) {
            const data = json.data;
            if (data.profile) {
              setProfileState(data.profile);
              setStored('profile', data.profile);
            }
            if (data.timetable) {
              setTimetableState(data.timetable);
              setStored('timetable', data.timetable);
            }
            if (data.attendance) {
              setAttendanceState(data.attendance);
              setStored('attendance', data.attendance);
            }
            if (data.assignments) {
              setAssignmentsState(data.assignments);
              setStored('assignments', data.assignments);
            }
            if (data.examinations) {
              setExaminationsState(data.examinations);
              setStored('examinations', data.examinations);
            }
            if (data.results) {
              setResultsState(data.results);
              setStored('results', data.results);
            }
            if (data.feeObligations) {
              setFeeObligationsState(data.feeObligations);
              setStored('fee_obligations', data.feeObligations);
            }
            if (data.payments) {
              setPaymentsState(data.payments);
              setStored('payments', data.payments);
            }
            if (data.priorAcademicTranscripts) {
              setPriorAcademicTranscriptsState(data.priorAcademicTranscripts);
              setStored('prior_academic_transcripts', data.priorAcademicTranscripts);
            }
            if (data.enrolledSubjects) {
              setEnrolledSubjectsState(data.enrolledSubjects);
              setStored('enrolled_subjects', data.enrolledSubjects);
            }
            setIsLoaded(true);
          } else if (session.name) {
            // Graceful offline fallback using authenticated session token
            const parts = session.name.trim().split(/\s+/);
            const first = parts[0] || 'Student';
            const middle = parts.length > 2 ? parts[1] : '';
            const last = parts.length > 1 ? parts[parts.length - 1] : '';
            const studentId = session.studentId || `STU-2026-${Math.floor(1000 + Math.random() * 9000)}`;

            setProfileState((prev) => {
              const updated: StudentProfile = {
                ...prev,
                fullName: session.name,
                firstName: first,
                middleName: middle,
                lastName: last,
                email: session.email || prev.email,
                studentIdNumber: studentId,
              };
              setStored('profile', updated);
              return updated;
            });
            setIsLoaded(true);
          }
        })
        .catch((err) => {
          console.warn('[useStudentStore] Could not fetch student profile from server:', err);
        })
        .finally(() => {
          setIsLoading(false);
        });

      const syncInterval = window.setInterval(() => {
        fetch(`/api/v1/students/me?identifier=${encodeURIComponent(activeIdentifier)}&t=${Date.now()}`, {
          cache: 'no-store',
          headers: {
            'x-user-id': session.id || '',
            'x-user-username': session.username || '',
            'x-user-actor': session.actorCode || 'ACT_11',
            'x-student-id': session.studentId || '',
          },
        })
          .then((res) => res.json())
          .then((json) => {
            if (!json.success || !json.data) return;
            const data = json.data;
            if (data.profile) { setProfileState(data.profile); setStored('profile', data.profile); }
            if (data.timetable) { setTimetableState(data.timetable); setStored('timetable', data.timetable); }
            if (data.results) { setResultsState(data.results); setStored('results', data.results); }
            if (data.priorAcademicTranscripts) {
              setPriorAcademicTranscriptsState(data.priorAcademicTranscripts);
              setStored('prior_academic_transcripts', data.priorAcademicTranscripts);
            }
            if (data.enrolledSubjects) {
              setEnrolledSubjectsState(data.enrolledSubjects);
              setStored('enrolled_subjects', data.enrolledSubjects);
            }
            setIsLoaded(true);
          })
          .catch(() => undefined);
      }, 5000);
    } catch {
      // Ignored
    }

    return () => {
      if (syncInterval) window.clearInterval(syncInterval);
    };
  }, []);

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

  // 5. Submit Bank Transfer Deposit Slip
  const submitPaymentSlip = useCallback(
    (periodLabel: string, amountEtb: number, transactionRef: string, slipFileName: string) => {
      const newPayment: PaymentTransaction = {
        id: `pay-${Date.now()}`,
        transactionReference: transactionRef,
        periodLabel,
        amountEtb,
        paymentMethod: 'Bank Transfer (Slip)',
        status: 'Pending Verification',
        submittedAt: new Date().toISOString(),
        slipFileName,
      };

      setPayments((prev) => [newPayment, ...prev]);

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Payment Slip Uploaded',
          message: `Deposit slip for ${amountEtb.toLocaleString()} ETB (${periodLabel}) submitted. Awaiting finance verification.`,
          category: 'FINANCE',
          timestamp: 'Just now',
          isRead: false,
          actionUrl: '/student/finance',
        },
        ...prev,
      ]);
    },
    [setPayments, setNotifications]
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
  const totalPaidEtb = feeObligations.reduce((sum, o) => sum + o.amountAllocatedEtb, 0);
  const outstandingBalanceEtb = totalInvoicedEtb - totalPaidEtb;

  const latestPublishedResult = results[0];
  const totalCredits = results.reduce((sum, r) => sum + r.credits, 0);
  const totalWeightedPoints = results.reduce((sum, r) => sum + r.gpaPoint * r.credits, 0);
  const termGpa = totalCredits > 0 ? (totalWeightedPoints / totalCredits).toFixed(2) : '0.00';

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
    enrolledSubjects,
    // Actions
    updateContactInfo,
    submitAbsenceExplanation,
    submitAssignment,
    submitResultCorrectionRequest,
    submitPaymentSlip,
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
    latestPublishedResult,
    termGpa,
    unreadNotificationsCount,
  };
}
