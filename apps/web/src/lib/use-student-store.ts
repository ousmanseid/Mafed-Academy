'use client';

import { cachedJsonFetch } from './client-cache';
import { useFirstAnswer } from './first-answers';
import { announceDataLoad, onDataRetry } from './section-loader';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { notifyNotificationsChanged } from '@/lib/notification-badge';

import { useState, useEffect, useCallback, useRef } from 'react';
import { createSharedRoleStore } from './shared-role-store';
import { useOptionalPathname } from './route-scope';
import { extractApiError } from './api-error';
import {
  StudentProfile,
  TimetablePeriod,
  AttendanceRecordItem,
  AssignmentItem,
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
      'examinations', // legacy cache key removed with exam scheduling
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

// ---------------------------------------------------------------------------------------------------
// API helpers. Every read and write below goes to the authenticated BFF (/api/v1/*), which proxies to
// the NestJS API; nothing is invented on the client (no local ids, sizes, file names or success notes).
// ---------------------------------------------------------------------------------------------------

/** Upload limits enforced by POST /files/upload (FileValidationService defaults). */
export const STUDENT_UPLOAD_ACCEPT = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';
export const STUDENT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const STUDENT_UPLOAD_HINT = 'PDF, JPEG or PNG, up to 10 MB';

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Arrays come back bare or wrapped as { data } / { success, data }. */
function unwrapList(body: any, ...keys: string[]): any[] | null {
  if (Array.isArray(body)) return body;
  if (Array.isArray(body?.data)) return body.data;
  for (const key of keys) {
    if (Array.isArray(body?.[key])) return body[key];
    if (Array.isArray(body?.data?.[key])) return body.data[key];
  }
  return null;
}

// Always a fresh read (force), but one that joins an identical request the layout started a moment ago
// (e.g. /notifications for the unread badge) instead of sending a second one.
async function getList(url: string, ...keys: string[]): Promise<any[] | null> {
  const res = await cachedJsonFetch<unknown>(url, { force: true });
  if (!res.ok) return null;
  return unwrapList(res.data, ...keys);
}

async function sendJson(url: string, method: 'POST' | 'PUT', payload: unknown, fallback: string): Promise<any> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload ?? {}),
  });
  if (!res.ok) throw new Error(await extractApiError(res, fallback));
  return await res.json().catch(() => null);
}

/** Stores a file the student picked in private storage (DocumentFile) and returns its id. */
export async function uploadStudentFile(file: File): Promise<{ id: string; fileName: string; byteSize: number }> {
  if (!file || file.size === 0) throw new Error('The selected file is empty.');
  if (file.size > STUDENT_UPLOAD_MAX_BYTES) throw new Error(`"${file.name}" is larger than 10 MB.`);
  const fileDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`"${file.name}" could not be read.`));
    reader.readAsDataURL(file);
  });
  const body = await sendJson(
    '/api/v1/files/upload',
    'POST',
    { fileDataUrl, mimeType: file.type || 'application/pdf', originalName: file.name },
    `"${file.name}" could not be uploaded.`,
  );
  const id = body?.id || body?.data?.id;
  if (!id) throw new Error(`"${file.name}" could not be uploaded.`);
  return { id, fileName: body?.fileName || body?.data?.fileName || file.name, byteSize: Number(body?.byteSize ?? file.size) };
}

/** Counted by the server over the whole year; the attendance list holds the newest sessions only. */
const NO_ATTENDANCE = { total: 0, present: 0, late: 0, absent: 0, excused: 0, rate: 0 };

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function mapAttendance(a: any): AttendanceRecordItem {
  const date = String(a?.attendanceDate || a?.sessionDate || '').slice(0, 10);
  const parsed = date ? new Date(`${date}T00:00:00`) : null;
  const explanation = a?.explanation || null;
  const explanationStatus: AttendanceRecordItem['explanationStatus'] | undefined = explanation
    ? explanation.status === 'Approved' || explanation.status === 'Rejected'
      ? explanation.status
      : 'Submitted'
    : a?.explanationStatus;
  return {
    ...a,
    id: a?.id,
    attendanceDate: date,
    dayOfWeek: a?.dayOfWeek || (parsed && !isNaN(parsed.getTime()) ? WEEKDAYS[parsed.getDay()] : '') || '',
    sessionType: a?.sessionType || (a?.periodNo ? 'Morning' : 'Full Day'),
    periodNo: a?.periodNo ?? undefined,
    status: a?.status,
    subjectName: a?.subjectName || undefined,
    subjectCode: a?.subjectCode || undefined,
    instructorName: a?.instructorName || undefined,
    recordedByTeacher: a?.recordedByName || a?.recordedByTeacher || '',
    explanationSubmitted: Boolean(explanation) || Boolean(a?.explanationSubmitted),
    explanationText: explanation?.explanationText ?? a?.explanationText,
    explanationStatus,
    explanationDate: explanation?.submittedAt ? String(explanation.submittedAt).slice(0, 10) : a?.explanationDate,
  };
}

function mapAssignment(a: any): AssignmentItem {
  const files = (list: any[] | undefined) =>
    (Array.isArray(list) ? list : []).map((f: any) => ({
      name: f?.title || f?.name || 'file',
      size: formatFileSize(Number(f?.byteSize || 0)),
      url: f?.url || '',
    }));
  const sub = a?.submission || null;
  const subFiles = files(sub?.files);
  return {
    id: a.id,
    subjectName: a.subjectName || '',
    subjectCode: a.subjectCode || undefined,
    title: a.title || '',
    instructions: a.instructions || '',
    teacherName: a.teacherName || '',
    assignedDate: String(a.assignedDate || '').slice(0, 10),
    dueDate: a.dueDate || '',
    maxScore: Number(a.maxScore || 0),
    allowLate: Boolean(a.allowLate),
    status: a.status === 'Closed' ? 'Closed' : 'Published',
    learningMaterials: files(a.learningMaterials),
    submission: sub
      ? {
          id: sub.id,
          versionNo: Number(sub.versionNo || 1),
          submittedAt: sub.submittedAt,
          isLate: Boolean(sub.isLate),
          fileName: subFiles.map((f) => f.name).join(', '),
          fileSize: subFiles.map((f) => f.size).filter(Boolean).join(' + '),
          notes: sub.notes || undefined,
          status:
            sub.status === 'Graded'
              ? 'Graded'
              : sub.status === 'ResubmissionRequested' || sub.status === 'Resubmission Requested'
                ? 'ResubmissionRequested'
                : 'Submitted',
          score: sub.score ?? undefined,
          teacherFeedback: sub.teacherFeedback || undefined,
          gradedAt: sub.gradedAt || undefined,
          files: subFiles,
        }
      : undefined,
  };
}

function mapAnnouncement(a: any): StudentAnnouncementItem {
  const publishedAt = a.publishedAt || a.createdAt || '';
  const content = String(a.content || a.bodySanitized || '');
  return {
    id: a.id,
    title: a.title || '',
    category: (a.category || 'General') as StudentAnnouncementItem['category'],
    publishedAt,
    publishedDate: publishedAt ? String(publishedAt).slice(0, 10) : '',
    summary: content.length > 180 ? `${content.slice(0, 177)}...` : content,
    content,
    publisherName: 'MAFED Academy',
    authorName: 'MAFED Academy',
    authorRole: 'Official announcement',
    targetAudience: a.targetAudience || a.audienceScope || '',
    isPinned: Boolean(a.pinned),
  };
}

function notificationCategory(raw: string, title: string): StudentNotificationItem['category'] {
  const text = `${raw} ${title}`.toLowerCase();
  if (/attend|absen/.test(text)) return 'ATTENDANCE';
  if (/financ|fee|payment|invoice/.test(text)) return 'FINANCE';
  if (/exam/.test(text)) return 'EXAMINATION';
  if (/result|grade|mark/.test(text)) return 'RESULT';
  if (/assign|coursework|academic/.test(text)) return 'ASSIGNMENT';
  return 'SERVICE';
}

const NOTIFICATION_LINKS: Record<StudentNotificationItem['category'], string> = {
  ASSIGNMENT: '/student/assignments',
  ATTENDANCE: '/student/attendance',
  EXAMINATION: '/student/results',
  RESULT: '/student/results',
  FINANCE: '/student/finance',
  SERVICE: '/student/requests',
};

function mapNotification(n: any): StudentNotificationItem {
  const category = notificationCategory(String(n.category || ''), String(n.title || ''));
  const created = n.createdAt ? new Date(n.createdAt) : null;
  return {
    id: n.id,
    title: n.title || '',
    message: n.body || n.message || '',
    category,
    timestamp: created && !isNaN(created.getTime()) ? created.toLocaleString() : '',
    createdAt: created && !isNaN(created.getTime()) ? created.toISOString() : undefined,
    isRead: Boolean(n.readAt) || n.isRead === true,
    actionUrl: NOTIFICATION_LINKS[category],
  };
}

// Requests carry no subject column, so the portal writes "[<portal category>] <subject>" as the first line
// of the opening message and reads it back here.
const REQUEST_CATEGORY_TO_API: Record<string, string> = {
  'Academic Inquiry': 'AcademicInquiry',
  'Attendance Correction': 'AcademicInquiry',
  'Document Request': 'DocumentIssue',
  'Fee Clarification': 'FeeClarification',
  'General Support': 'Complaint',
  'General Inquiry': 'Complaint',
};
const REQUEST_CATEGORY_FROM_API: Record<string, ServiceRequestItem['category']> = {
  AcademicInquiry: 'Academic Inquiry',
  DocumentIssue: 'Document Request',
  FeeClarification: 'Fee Clarification',
  Complaint: 'General Support',
};
const REQUEST_OFFICE: Record<string, string> = {
  AcademicInquiry: 'Academic office',
  DocumentIssue: 'Registrar office',
  FeeClarification: 'Finance office',
  Complaint: 'Student services',
};
const REQUEST_STATUS: Record<string, ServiceRequestItem['status']> = {
  Submitted: 'Submitted',
  Assigned: 'Assigned',
  InProgress: 'In Progress',
  PendingUserResponse: 'In Progress',
  Resolved: 'Resolved',
  Closed: 'Closed',
  Rejected: 'Closed',
};

function composeRequestMessage(category: string, subject: string, description: string): string {
  return `[${category}] ${subject.trim()}\n\n${description.trim()}`;
}

function mapRequest(r: any): ServiceRequestItem {
  const comments: any[] = Array.isArray(r.comments) ? r.comments : [];
  const first = String(comments[0]?.bodySanitized || '');
  const header = first.match(/^\[([^\]\n]+)\]\s*([^\n]*)\n*([\s\S]*)$/);
  const portalCategory = header?.[1] && REQUEST_CATEGORY_TO_API[header[1]] ? header[1] : null;
  const category = ((portalCategory === 'General Inquiry' ? 'General Support' : portalCategory) ||
    REQUEST_CATEGORY_FROM_API[r.category] ||
    'General Support') as ServiceRequestItem['category'];
  const subject = header?.[2]?.trim() || `${category} request`;
  const description = header ? (header[3] || '').trim() : first;
  return {
    id: r.id,
    ticketNumber: r.ticketNumber || '',
    category,
    priority: (['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(r.priority) ? r.priority : 'MEDIUM') as ServiceRequestItem['priority'],
    subject,
    description,
    status: REQUEST_STATUS[r.status] || 'Submitted',
    assignedOffice: REQUEST_OFFICE[r.category] || 'Student services',
    submittedAt: r.createdAt || '',
    updatedAt: r.updatedAt || r.createdAt || '',
    comments: comments.map((c: any, idx: number) => {
      const mine = c.authorUserId && c.authorUserId === r.submittedByUserId;
      return {
        id: c.id,
        authorName: mine ? 'You' : 'School staff',
        authorRole: mine ? 'Student' : 'Staff',
        body: idx === 0 && header ? description : String(c.bodySanitized || ''),
        createdAt: c.createdAt || '',
      };
    }),
  };
}

/** The profile with what the student's own record says. */
function withProfile(prev: StudentProfile, json: any): StudentProfile {
  const payload = json.data || json;
  const found = json.profile || payload.profile || json.student;
  if (!found) return prev;
  return {
    ...prev,
    ...found,
    studentIdNumber: found.studentCode || found.studentIdNumber || prev.studentIdNumber,
    cardSerial: found.cardSerial || payload.digitalIdCard?.cardSerial || prev.cardSerial,
    accountManagementMode: found.accountManagementMode || prev.accountManagementMode || 'Guardian',
  };
}

type StudentSlice = 'assignments' | 'timetable' | 'announcements' | 'notifications' | 'requests' | 'feeTotals' | 'profile';
const ALL_SLICES: StudentSlice[] = ['profile', 'feeTotals', 'timetable', 'assignments', 'announcements', 'notifications', 'requests'];
/** What each page shows. The rest is loaded when its page is opened: browsers send only a few requests at a time. */
const PAGE_SLICES: Record<string, StudentSlice[]> = {
  '/student': ['profile', 'feeTotals', 'timetable', 'assignments', 'announcements', 'notifications'],
  '/student/announcements': ['announcements'],
  '/student/assignments': ['assignments'],
  '/student/attendance': ['profile'],
  // Read their own data (the fees panel, the documents list): nothing else is loaded for them.
  '/student/documents': [],
  '/student/finance': [],
  '/student/notifications': ['notifications'],
  '/student/requests': ['requests'],
  '/student/results': ['profile'],
  '/student/timetable': ['timetable', 'profile'],
};

function useStudentStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const loadedSlices = useRef<Set<StudentSlice>>(new Set());
  // What the server sent with the page; the reads below replace it as always.
  const firstRecord = useFirstAnswer<any>('/api/v1/students/me');
  const firstTimetable = useFirstAnswer<any>('/api/v1/students/me/timetable');
  const firstAssignments = useFirstAnswer<any>('/api/v1/students/me/assignments');
  const record = firstRecord?.success ? firstRecord : null;
  const [profile, setProfileState] = useState<StudentProfile>(() => (record ? withProfile(getInitialProfile(), record) : getInitialProfile()));
  const [timetable, setTimetableState] = useState<TimetablePeriod[]>(() => (firstTimetable ? (unwrapList(firstTimetable) ?? []) : []));
  const [attendance, setAttendanceState] = useState<AttendanceRecordItem[]>(() =>
    getStored('attendance', [])
  );
  const [assignments, setAssignmentsState] = useState<AssignmentItem[]>(() => (firstAssignments ? (unwrapList(firstAssignments) ?? []).map(mapAssignment) : []));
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
  const [attendanceSummary, setAttendanceSummary] = useState(() => record?.attendanceSummary || record?.data?.attendanceSummary || NO_ATTENDANCE);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const reloadRef = useRef<Partial<Record<StudentSlice, () => Promise<void>>> | null>(null);

  // Authenticated Student Session & Live PostgreSQL Synchronization
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    let active = true;
    clearAllStudentState();
    if (!record) setIsLoading(true);
    // Which parts could not be read; they are named on screen instead of looking empty.
    const failed = new Set<string>();
    const settle = (label: string, ok: boolean) => {
      if (!active || (ok ? !failed.delete(label) : failed.has(label))) return;
      if (!ok) failed.add(label);
      announceDataLoad({ source: 'student', failedSections: [...failed] });
    };

    // The first read takes the answer that was asked for while the page was opening; every later one asks again.
    let firstProfileRead = true;
    const readProfile = () => {
      const force = !firstProfileRead;
      firstProfileRead = false;
      return cachedJsonFetch<any>('/api/v1/students/me', { force });
    };
    const fetchMyStudentProfile = () =>
      readProfile()
        .then((res) => (res.ok ? res.data : null))
        .then((json) => {
          settle('Your school record', Boolean(json?.success));
          if (!active || !json?.success) return;
          const payload = json.data || json;
          const profilePayload = json.profile || payload.profile || json.student;
          if (profilePayload) {
            setProfileState((prev) => withProfile(prev, json));
            setMustChangePassword(Boolean(profilePayload.mustChangePassword));
          }
          const attendanceList = json.attendance || payload.attendance;
          if (Array.isArray(attendanceList)) setAttendanceState(attendanceList.map(mapAttendance));
          setAttendanceSummary(json.attendanceSummary || payload.attendanceSummary || NO_ATTENDANCE);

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
          settle('Fees', Boolean(body));
          if (!active || !body) return;
          const payload = body && typeof body === 'object' && 'data' in body && !('invoices' in body) ? body.data : body;
          const invoices = Array.isArray(payload?.invoices) ? payload.invoices : null;
          if (!invoices) return;
          const sum = (pick: (i: any) => number) => Math.round(invoices.reduce((t: number, i: any) => t + (Number(pick(i)) || 0), 0) * 100) / 100;
          setFeeTotals({ outstandingEtb: sum((i) => i.remainingEtb), paidEtb: sum((i) => i.amountPaidEtb) });
        })
        .catch(() => {});

    // Timetable, coursework, announcements, notifications and requests each come from their
    // own endpoint. A failed read keeps what is already shown (never replaced by invented rows).
    const loadInto = <T,>(label: string, url: string, map: (row: any) => T, set: (rows: T[]) => void, ...keys: string[]) =>
      getList(url, ...keys)
        .then((rows) => {
          settle(label, rows !== null);
          if (active && rows) set(rows.map(map));
        })
        .catch(() => {});
    const loadTimetable = () => loadInto('Timetable', '/api/v1/students/me/timetable', (p) => p as TimetablePeriod, setTimetableState);
    const loadAssignments = () => loadInto('Assignments', '/api/v1/students/me/assignments', mapAssignment, setAssignmentsState);
    const loadAnnouncements = () =>
      loadInto('Announcements', '/api/v1/communications/announcements/feed', mapAnnouncement, setAnnouncementsState, 'announcements');
    const loadNotifications = () =>
      loadInto('Notifications', '/api/v1/notifications', mapNotification, setNotificationsState, 'notifications');
    const loadRequests = () =>
      loadInto('Requests', '/api/v1/communications/requests/my-requests', mapRequest, setRequestsState, 'requests');
    reloadRef.current = {
      assignments: loadAssignments,
      timetable: loadTimetable,
      announcements: loadAnnouncements,
      notifications: loadNotifications,
      requests: loadRequests,
      feeTotals: fetchFeeTotals,
      profile: () => fetchMyStudentProfile().then(() => undefined),
    };

    const first = PAGE_SLICES[pathnameRef.current ?? ''] ?? ALL_SLICES;
    loadedSlices.current = new Set(first);
    const started = first.map((slice) => reloadRef.current![slice]!());
    const main = first.indexOf('profile');
    void (main >= 0 ? started[main]! : Promise.all(started)).finally(() => {
      if (active) setIsLoading(false);
    });

    // Live SSE (useRealtimeSync) updates changed domains immediately and handles tab-focus revalidation,
    // so no redundant 5-endpoint 60s background poll is needed here.
    const stopRetry = onDataRetry('student', () => {
      failed.clear();
      for (const slice of loadedSlices.current) void reloadRef.current?.[slice]?.();
    });
    return () => {
      active = false;
      stopRetry();
    };
  }, [enabled]);

  // Another page of the portal was opened: load what it shows and nothing that is already here.
  useEffect(() => {
    if (!enabled) return;
    for (const slice of PAGE_SLICES[pathname ?? ''] ?? ALL_SLICES) {
      if (loadedSlices.current.has(slice)) continue;
      loadedSlices.current.add(slice);
      void reloadRef.current?.[slice]?.();
    }
  }, [enabled, pathname]);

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

  const reload = useCallback(async (...keys: StudentSlice[]) => {
    const loaders = reloadRef.current;
    if (!loaders) return;
    // A part no page has shown yet is read fresh when its page is opened.
    await Promise.all(keys.filter((k) => loadedSlices.current.has(k)).map((k) => loaders[k]?.()));
  }, []);
  // Live server events refresh only the slices affected by each domain, and only on the owning store instance.
  useRealtimeSync(['notifications'], () => void reload('notifications'), enabled);
  useRealtimeSync(['finance'], () => void reload('feeTotals'), enabled);
  useRealtimeSync(['results'], () => void reload('profile'), enabled);
  useRealtimeSync(['academics'], () => void reload('assignments', 'timetable'), enabled);
  useRealtimeSync(['students'], () => void reload('profile', 'announcements', 'requests'), enabled);

  // 1. Update Contact Information. Only the phone number can be changed by the student (PUT /profile ->
  // /staff/me/contact, the self-service contact endpoint of every account). The home address is kept by
  // the Registrar; no endpoint lets a student change it, so an address change is refused, never faked.
  const updateContactInfo = useCallback(
    async (phone: string, addressSubcity: string, addressCity: string) => {
      if (
        (addressSubcity ?? '') !== (profile.addressSubcity ?? '') ||
        (addressCity ?? '') !== (profile.addressCity ?? '')
      ) {
        throw new Error('Address changes are not available online. Please ask the Registrar office to update your address.');
      }
      if ((phone ?? '').trim() === (profile.phone ?? '').trim()) return;
      await sendJson('/api/v1/profile', 'PUT', { phone: phone.trim() }, 'Your phone number could not be saved.');
      setProfile((prev) => ({ ...prev, phone: phone.trim() }));
      await reload('profile');
    },
    [profile.addressSubcity, profile.addressCity, profile.phone, setProfile, reload]
  );

  // 2. Submit Absence Explanation (POST /attendance/explanations, optional evidence file uploaded first)
  const submitAbsenceExplanation = useCallback(
    async (attendanceId: string, explanationText: string, evidenceFile?: File | null) => {
      if (!attendanceId) throw new Error('Select the absent session to explain.');
      if (!explanationText.trim()) throw new Error('Explanation text cannot be empty.');
      const evidence = evidenceFile ? await uploadStudentFile(evidenceFile) : null;
      const saved = await sendJson(
        '/api/v1/attendance/explanations',
        'POST',
        {
          attendanceRecordId: attendanceId,
          explanationText: explanationText.trim(),
          ...(evidence ? { evidenceFileId: evidence.id } : {}),
        },
        'Your absence explanation could not be submitted.',
      );
      setAttendance((prev) =>
        prev.map((item) =>
          item.id === attendanceId
            ? {
                ...item,
                explanationSubmitted: true,
                explanationText: saved?.explanationText ?? explanationText.trim(),
                explanationStatus: 'Submitted',
                explanationDate: String(saved?.createdAt || '').slice(0, 10) || item.explanationDate,
                evidenceFileName: evidence?.fileName,
              }
            : item
        )
      );
      await reload('profile', 'notifications');
    },
    [setAttendance, reload]
  );

  // 3. Submit Assignment: upload the chosen files, then record a versioned submission.
  const submitAssignment = useCallback(
    async (assignmentId: string, files: File | File[], notes?: string) => {
      const list = (Array.isArray(files) ? files : [files]).filter(Boolean);
      if (list.length === 0) throw new Error('Choose the file to submit.');
      const uploaded: Array<{ id: string }> = [];
      for (const file of list) uploaded.push(await uploadStudentFile(file));
      const body = await sendJson(
        `/api/v1/students/me/assignments/${encodeURIComponent(assignmentId)}/submissions`,
        'POST',
        { documentFileIds: uploaded.map((u) => u.id), ...(notes?.trim() ? { notes: notes.trim() } : {}) },
        'Your submission could not be recorded.',
      );
      await reload('assignments', 'notifications');
      const data = body?.data || body;
      return { versionNo: Number(data?.versionNo || 0), isLate: Boolean(data?.isLate) };
    },
    [reload]
  );

  // 6. Create Service Request Ticket (POST /communications/requests; the API assigns the ticket number)
  const createServiceRequest = useCallback(
    async (
      category: ServiceRequestItem['category'] | 'General Inquiry',
      priority: ServiceRequestItem['priority'],
      subject: string,
      description: string,
    ): Promise<string> => {
      if (!subject.trim() || !description.trim()) throw new Error('Enter a subject and a description.');
      const created = await sendJson(
        '/api/v1/communications/requests',
        'POST',
        {
          category: REQUEST_CATEGORY_TO_API[category] || 'Complaint',
          priority,
          initialMessage: composeRequestMessage(category, subject, description),
          ...(profile.id ? { studentId: profile.id } : {}),
        },
        'Your request could not be submitted.',
      );
      await reload('requests', 'notifications');
      const ticketNumber = created?.ticketNumber || created?.data?.ticketNumber;
      if (!ticketNumber) throw new Error('The request was not confirmed by the server.');
      return ticketNumber;
    },
    [profile.id, reload]
  );

  // 4. Request Result Correction (Appeal), sent as a real Academic Inquiry request.
  const submitResultCorrectionRequest = useCallback(
    (subjectName: string, subjectCode: string, reason: string): Promise<string> =>
      createServiceRequest(
        'Academic Inquiry',
        'MEDIUM',
        `Result Review Appeal: ${subjectName}${subjectCode ? ` (${subjectCode})` : ''}`,
        reason,
      ),
    [createServiceRequest]
  );

  // 7. Add Comment to Service Request (POST /communications/requests/:id/comments)
  const addRequestComment = useCallback(
    async (requestId: string, body: string) => {
      if (!body.trim()) throw new Error('Write a reply first.');
      await sendJson(
        `/api/v1/communications/requests/${encodeURIComponent(requestId)}/comments`,
        'POST',
        { body: body.trim() },
        'Your reply could not be sent.',
      );
      await reload('requests');
    },
    [reload]
  );

  // 8. Notifications read tracking (POST /notifications/:id/read and POST /notifications = read-all)
  const markNotificationAsRead = useCallback(
    async (notificationId: string) => {
      await sendJson(
        `/api/v1/notifications/${encodeURIComponent(notificationId)}/read`,
        'POST',
        {},
        'The notification could not be marked as read.',
      );
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
      );
      notifyNotificationsChanged();
    },
    [setNotifications]
  );

  const markAllNotificationsAsRead = useCallback(async () => {
    await sendJson('/api/v1/notifications', 'POST', {}, 'Notifications could not be marked as read.');
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    notifyNotificationsChanged();
  }, [setNotifications]);

  // Derived statistics (calculated strictly from database items)
  const attendanceRate = attendanceSummary.rate;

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
    (() => {
      // Only results that carry a score are averaged; a missing score is never counted as 0.
      const scored = results
        .map((r: any) => r.percentage ?? r.finalScore ?? r.totalScore)
        .filter((v: unknown) => v !== null && v !== undefined && Number.isFinite(Number(v)))
        .map(Number);
      return scored.length > 0 ? Math.round((scored.reduce((a: number, b: number) => a + b, 0) / scored.length) * 10) / 10 : 0;
    })();

  const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;

  return {
    isLoading,
    isLoaded,
    profile,
    timetable,
    attendance,
    assignments,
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
    attendanceSummary,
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
