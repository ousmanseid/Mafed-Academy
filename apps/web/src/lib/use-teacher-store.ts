'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { extractApiError } from './api-error';
import { announceDataLoad, onDataRetry } from './section-loader';
import { cachedJsonFetch, expireClientCache, getCachedSnapshot } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
import { useFirstAnswer } from './first-answers';
import { createSharedRoleStore } from './shared-role-store';

export interface TeacherAssignmentSummary {
  id: string;
  employeeId: string;
  academicYearId: string;
  academicYearName: string;
  sectionId: string;
  sectionName: string;
  gradeId: string | null;
  gradeName: string | null;
  streamName?: string | null;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string | null;
  departmentName: string | null;
  assignmentRole: string;
  enrolledStudentsCount: number;
  classroom?: string | null;
  weeklyPeriodsCount?: number;
}

export interface TeacherScheduleSlot {
  id: string;
  timetableId?: string;
  dayOfWeek?: number;
  periodNo: number;
  subjectId?: string;
  subjectName: string;
  subjectCode?: string;
  sectionId?: string;
  sectionName: string;
  gradeName?: string;
  roomCode: string;
  building: string;
  startTime: string;
  endTime: string;
  termName?: string;
  academicYearName?: string;
  readOnly?: boolean;
  /** Today's lessons only: whether attendance is already saved for this lesson. */
  attendanceRecorded?: boolean;
}

export interface TeacherTimetableConflict {
  type: string;
  dayOfWeek: number;
  periodNo: number;
  slotIds: string[];
  description: string;
}

export interface TeacherMaterialItem {
  id: string;
  teacherAssignmentId: string;
  assignmentRefId?: string | null;
  title: string;
  description: string;
  publishedAt: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  gradeId: string | null;
  gradeName: string;
  sectionId: string;
  sectionName: string;
  academicYearName: string;
  documentFileId: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  downloadUrl: string | null;
}

export interface TeacherOverviewData {
  teacher: {
    employeeId: string;
    employeeCode: string;
    fullName: string;
    email: string;
    phone: string;
    username?: string | null;
    jobTitle?: string | null;
    departmentName?: string | null;
    hireDate?: string | null;
    employmentStatus?: string | null;
    accountStatus?: string | null;
    accountActivatedAt?: string | null;
    contract?: {
      contractType: string;
      startDate: string;
      endDate: string | null;
      status: string;
      versionNo: number;
    } | null;
  };
  /** Derived live from active teacher_assignment rows on every overview request. */
  assignmentStatus?: 'ASSIGNED' | 'AWAITING_ASSIGNMENT';
  checkedAt?: string;
  metrics: {
    assignedSectionsCount: number;
    assignedSubjectsCount: number;
    totalStudentsCount: number;
    pendingGradingCount: number;
    lessonPlansCount: number;
    weeklyPeriodsCount: number;
    classesToday?: number;
    attendanceNotRecorded?: number;
    assignmentsAwaitingGrading?: number;
    marksOutstanding?: number;
    returnedMarkSubmissions?: number;
    pendingDepartmentalApprovals?: number | null;
    pendingGradeApprovals?: number | null;
    teachingAssignmentCoverage?: number | null;
  };
  timetableConflictsCount?: number;
  assignments: TeacherAssignmentSummary[];
  todaysSchedule: TeacherScheduleSlot[];
  departmentLeadership: {
    appointmentId: string;
    departmentId: string;
    departmentName: string;
    pendingMarkSubmissions: number;
    pendingLessonReviews: number;
  } | null;
  gradeLeadership: {
    appointmentId: string;
    gradeId: string;
    gradeName: string;
    openDisciplinaryCases: number;
    pendingGradeMarkReviews: number;
    activeProbationCases: number;
  } | null;
}

export interface TeacherCourseworkItem {
  id: string;
  teacherAssignmentId: string;
  academicYearName?: string;
  termName?: string;
  sectionName: string;
  subjectName: string;
  gradeName?: string;
  title: string;
  instructions: string;
  maxScore: number;
  dueAt: string;
  allowLate: boolean;
  status: string;
  submissionsCount: number;
  lateSubmissionsCount?: number;
  gradedCount: number;
  pendingCount: number;
  supportingMaterials?: {
    id: string;
    title: string;
    documentFileId: string;
    originalFilename: string;
    downloadUrl: string | null;
  }[];
}

export interface TeacherSubmissionItem {
  id: string;
  assignmentId: string;
  studentEnrollmentId?: string;
  assignmentTitle: string;
  maxScore: number;
  sectionName: string;
  subjectName: string;
  academicYearName?: string;
  studentCode: string;
  studentName: string;
  versionNo: number;
  submittedAt: string | null;
  isLate: boolean;
  isMissing?: boolean;
  notes?: string | null;
  status: 'Pending Review' | 'Graded' | 'ResubmissionRequested' | 'Not Submitted';
  score: number | null;
  comment: string | null;
  gradedAt?: string | null;
  files?: {
    id: string;
    documentFileId: string;
    originalFilename: string;
    mimeType: string;
    byteSize: number;
    downloadUrl: string | null;
  }[];
}

export interface TeacherLessonPlanItem {
  id: string;
  teacherAssignmentId: string;
  sectionName: string;
  subjectName: string;
  weekNumber: number;
  title: string;
  objectives: string;
  materialsSummary: string;
  status: string;
  reviewComment?: string | null;
  reviewedAt?: string | null;
  updatedAt: string;
}

export interface TeacherStudentItem {
  studentEnrollmentId: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  gender: string;
  sectionId: string | null;
  sectionName: string;
  registeredSubjectIds?: string[];
  attendanceRate: number;
  absenceCount: number;
  pastoralNotes: {
    id: string;
    noteType: string;
    summary: string;
    isConfidential: boolean;
    createdAt: string;
  }[];
}

export interface TeacherGradebookData {
  employeeId: string;
  activeAssignment?: TeacherAssignmentSummary;
  assignments: TeacherAssignmentSummary[];
  examinations: {
    id: string;
    name: string;
    status: string;
    gradeId: string;
    termName?: string | null;
    semester?: string | null;
  }[];
  draftExaminationNames?: string[];
  activeExaminationId: string | null;
  /** Draft → Complete → Submitted → Under Review → Approved → Published. */
  workflowStage?: 'Draft' | 'Complete' | 'Submitted' | 'Under Review' | 'Approved' | 'Published';
  /** The latest version was returned by the Department Head for correction. */
  returnedForCorrection?: boolean;
  /** Per component: students with a mark entered and still missing. */
  componentProgress?: { componentId: string; name: string; entered: number; missing: number; complete: boolean }[];
  /** Students enrolled in the section (registered in this course or not). */
  sectionEnrolledCount?: number;
  /** The examination's semester (the roster is the students registered in the course for it). */
  semester?: string | null;
  /** Marks can be entered only while the Registrar has the examination open. */
  marksOpen?: boolean;
  /** Why marks cannot be submitted because of the assessment set-up, or null. */
  structureProblem?: string | null;
  components: {
    id: string;
    name: string;
    maxScore: number;
    weightPercent: number;
    /** Whether the Registrar's mark-entry period for this assessment type is open now. */
    entryOpen?: boolean;
    entryClosedReason?: string | null;
  }[];
  /** Registrar's mark-entry periods per assessment type (Test / Assignment / Final). */
  entryWindows?: Array<{ category: string; label: string; opensAt: string | null; closesAt: string | null; open: boolean; reason: string | null }>;
  roster: {
    studentEnrollmentId: string;
    studentCode: string;
    studentName: string;
    /** rawScore null = not entered yet. */
    scoresByComponent: Record<string, { rawScore: number | null; status: string }>;
    weightedTotal: number;
    complete?: boolean;
  }[];
  latestStatus?: string;
  isLocked?: boolean;
  submissions: {
    id: string;
    versionNo?: number;
    status: string;
    submittedByName?: string;
    submittedAt?: string | null;
    approvals: {
      id?: string;
      decision: string;
      comments?: string | null;
      approvalStage: string;
      approverName?: string;
      createdAt?: string;
    }[];
  }[];
  publication?: {
    id: string;
    versionNo: number;
    publishedAt: string;
    resultsByEnrollment: Record<string, { finalScore: number; letterGrade: string | null }>;
  } | null;
  correctionRequests?: {
    id: string;
    studentEnrollmentId: string;
    proposedScore: number;
    reason: string;
    status: string;
    createdAt: string;
  }[];
}

function getTeacherSlices(pathname: string | null): string[] {
  if (!pathname) {
    return ['overview', 'timetable', 'assignments', 'submissions', 'lessons', 'materials', 'students', 'profile'];
  }
  if (pathname.startsWith('/teacher/department') || pathname.startsWith('/teacher/grade')) {
    return [];
  }
  if (pathname.startsWith('/teacher/gradebook') || pathname.startsWith('/teacher/attendance')) {
    return [];
  }
  if (pathname.startsWith('/teacher/timetable')) return ['timetable'];
  if (pathname.startsWith('/teacher/assignments')) return ['assignments', 'materials'];
  if (pathname.startsWith('/teacher/submissions')) return ['submissions', 'assignments'];
  if (pathname.startsWith('/teacher/lessons')) return ['lessons', 'overview'];
  if (pathname.startsWith('/teacher/students')) return ['students', 'overview'];
  if (pathname.startsWith('/teacher/profile')) return ['profile'];
  return ['overview'];
}

function assignmentSignature(data: TeacherOverviewData): string {
  const rows = Array.isArray(data.assignments) ? data.assignments : [];
  return `${data.assignmentStatus || ''}|${rows
    .map((a: any) => a.id || `${a.sectionId}:${a.subjectId}`)
    .sort()
    .join(',')}`;
}

interface GradebookParams {
  examinationId?: string;
  sectionId?: string;
  subjectId?: string;
  academicYearId?: string;
}

function gradebookUrl(params?: GradebookParams): string {
  const sp = new URLSearchParams();
  if (params?.examinationId) sp.set('examinationId', params.examinationId);
  if (params?.sectionId) sp.set('sectionId', params.sectionId);
  if (params?.subjectId) sp.set('subjectId', params.subjectId);
  if (params?.academicYearId) sp.set('academicYearId', params.academicYearId);
  const q = sp.toString();
  return `/api/v1/teacher/marks${q ? `?${q}` : ''}`;
}

function useTeacherStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const first = useFirstAnswer<TeacherOverviewData>('/api/v1/teacher/overview');
  const [loading, setLoading] = useState(!first);
  const [error, setError] = useState<string | null>(null);
  const loadedSlicesRef = useRef<Set<string>>(new Set());
  /** Slices whose data has been shown before (kept across refreshes; see `blocking` in refresh). */
  const seenSlicesRef = useRef<Set<string>>(new Set(first ? ['overview'] : []));
  const blockingLoadsRef = useRef(0);
  const assignmentSignatureRef = useRef<string | null>(null);
  const [overview, setOverview] = useState<TeacherOverviewData | null>(first ?? null);
  const [timetable, setTimetable] = useState<TeacherScheduleSlot[]>([]);
  const [timetableConflicts, setTimetableConflicts] = useState<TeacherTimetableConflict[]>([]);
  const [coursework, setCoursework] = useState<TeacherCourseworkItem[]>([]);
  const [teacherAssignments, setTeacherAssignments] = useState<TeacherAssignmentSummary[]>(Array.isArray(first?.assignments) ? first.assignments : []);
  const [submissions, setSubmissions] = useState<TeacherSubmissionItem[]>([]);
  const [lessonPlans, setLessonPlans] = useState<TeacherLessonPlanItem[]>([]);
  const [materials, setMaterials] = useState<TeacherMaterialItem[]>([]);
  const [students, setStudents] = useState<TeacherStudentItem[]>([]);
  const [profile, setProfile] = useState<{
    employeeId: string;
    employeeCode: string;
    username?: string;
    fullName: string;
    email: string;
    phone: string;
    hireDate: string;
    employmentStatus: string;
    departmentName?: string | null;
    teachingMajor?: string | null;
    qualifiedSubjects?: string[];
    roles?: string[];
    assignments: TeacherAssignmentSummary[];
    appointments: {
      id: string;
      appointmentType: string;
      departmentName?: string | null;
      gradeName?: string | null;
      startDate: string;
      endDate: string;
      status: string;
    }[];
  } | null>(null);

  const refresh = useCallback(
    async (force = false, quiet = false, prefetchPath: string | null = null) => {
      if (!enabled) return;
      if (force) {
        for (const slice of loadedSlicesRef.current) seenSlicesRef.current.add(slice);
        loadedSlicesRef.current.clear();
        expireClientCache('/api/v1/teacher/');
      }
      const needed = getTeacherSlices(prefetchPath ?? pathname).filter(
        (slice) => force || !loadedSlicesRef.current.has(slice),
      );
      if (needed.length === 0) {
        if (!prefetchPath) setLoading(false);
        return;
      }

      // The loading state is only for data that has never been on screen. A slice shown before keeps its
      // rows while it reloads (after a save, on retry, on a live event).
      const blocking = !quiet && needed.some((slice) => !seenSlicesRef.current.has(slice));
      if (blocking) {
        blockingLoadsRef.current += 1;
        setLoading(true);
      }
      const showError = prefetchPath ? () => undefined : setError;
      showError(null);
      const failedSections: string[] = [];
      try {
        const jobs: Array<Promise<void>> = [];
        for (const slice of needed) {
          if (slice === 'overview') {
            jobs.push(
              cachedSectionJson<TeacherOverviewData>('/api/v1/teacher/overview', { force }).then(
                ({ ok, data, error: errMsg }) => {
                  if (!ok || !data) {
                    failedSections.push('Overview');
                    showError(errMsg || 'Unable to load Teacher workspace data.');
                  } else {
                    setOverview(data);
                    assignmentSignatureRef.current = assignmentSignature(data);
                    if (Array.isArray(data.assignments)) setTeacherAssignments(data.assignments);
                    loadedSlicesRef.current.add('overview');
                  }
                },
              ),
            );
          } else if (slice === 'timetable') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/teacher/timetable', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Timetable');
                else {
                  if (Array.isArray(data)) {
                    setTimetable(data);
                    setTimetableConflicts([]);
                  } else if (Array.isArray(data.slots)) {
                    setTimetable(data.slots);
                    setTimetableConflicts(Array.isArray(data.conflicts) ? data.conflicts : []);
                  }
                  loadedSlicesRef.current.add('timetable');
                }
              }),
            );
          } else if (slice === 'assignments') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/teacher/assignments', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Assignments');
                  else {
                    if (Array.isArray(data.coursework)) setCoursework(data.coursework);
                    if (Array.isArray(data.teacherAssignments)) {
                      setTeacherAssignments(data.teacherAssignments);
                    }
                    loadedSlicesRef.current.add('assignments');
                  }
                },
              ),
            );
          } else if (slice === 'submissions') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/teacher/submissions', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Submissions');
                  else {
                    if (Array.isArray(data)) setSubmissions(data);
                    loadedSlicesRef.current.add('submissions');
                  }
                },
              ),
            );
          } else if (slice === 'lessons') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/teacher/lessons', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Lessons');
                else {
                  if (Array.isArray(data.lessonPlans)) setLessonPlans(data.lessonPlans);
                  loadedSlicesRef.current.add('lessons');
                }
              }),
            );
          } else if (slice === 'materials') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/teacher/materials', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Materials');
                else {
                  if (Array.isArray(data)) setMaterials(data);
                  loadedSlicesRef.current.add('materials');
                }
              }),
            );
          } else if (slice === 'students') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/teacher/students', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Students');
                else {
                  if (Array.isArray(data.students)) setStudents(data.students);
                  loadedSlicesRef.current.add('students');
                }
              }),
            );
          } else if (slice === 'profile') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/teacher/profile', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Profile');
                else {
                  setProfile(data);
                  loadedSlicesRef.current.add('profile');
                }
              }),
            );
          }
        }
        await Promise.all(jobs);
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Unable to synchronize Teacher portal.');
      } finally {
        if (!prefetchPath) announceDataLoad({ source: 'teacher', failedSections });
        if (blocking) blockingLoadsRef.current -= 1;
        if (blocking && blockingLoadsRef.current === 0) setLoading(false);
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('teacher', () => void refresh(true));
  }, [refresh, enabled]);

  // Live assignment sync: when a Department Head assigns, changes or removes a class, the teacher
  // sees it without signing out. Re-checks the overview every minute while the tab is visible and
  // whenever the tab regains focus; any change in the assignment set reloads every teacher slice.
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    if (!getTeacherSlices(pathname).includes('overview')) return;
    let cancelled = false;
    let inFlight = false;
    const check = async () => {
      if (inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const { ok, data } = await cachedSectionJson<TeacherOverviewData>('/api/v1/teacher/overview', {
          force: true,
        });
        if (cancelled || !ok || !data) return;
        const next = assignmentSignature(data);
        if (assignmentSignatureRef.current !== null && next !== assignmentSignatureRef.current) {
          await refresh(true, true);
        } else {
          assignmentSignatureRef.current = next;
          setOverview(data);
        }
      } finally {
        inFlight = false;
      }
    };
    const timer = window.setInterval(() => void check(), 120_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled, pathname, refresh]);

  const postJson = useCallback(
    async (url: string, body: unknown, method: 'POST' | 'PUT' = 'POST') => {
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Request failed.'));
      }
      const data = await res.json();
      void refresh(true, true); // confirmed by the server: reload in the background
      return data;
    },
    [refresh],
  );

  const loadSubmissions = useCallback(
    async (params?: { assignmentId?: string; includeMissing?: boolean }): Promise<TeacherSubmissionItem[]> => {
      const sp = new URLSearchParams();
      if (params?.assignmentId && params.assignmentId !== 'ALL') sp.set('assignmentId', params.assignmentId);
      if (params?.includeMissing) sp.set('includeMissing', 'true');
      const q = sp.toString();
      const res = await fetch(`/api/v1/teacher/submissions${q ? `?${q}` : ''}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to load student submissions.'));
      }
      const data = await res.json();
      const rows = Array.isArray(data) ? data : [];
      setSubmissions(rows);
      return rows;
    },
    [],
  );

  /** The mark sheet, always read from the server. */
  const loadGradebook = useCallback(async (params?: GradebookParams): Promise<TeacherGradebookData> => {
    const res = await cachedJsonFetch<TeacherGradebookData>(gradebookUrl(params), { force: true });
    if (!res.ok) throw new Error(res.error || 'Unable to load classroom gradebook.');
    return res.data;
  }, []);

  /** The same sheet as last seen, to show (read-only) while the server's copy loads. */
  const peekGradebook = useCallback(
    (params?: GradebookParams) => getCachedSnapshot<TeacherGradebookData>(gradebookUrl(params)),
    [],
  );

  const saveDraftMarks = useCallback(
    async (payload: {
      examinationId: string;
      sectionId: string;
      subjectId: string;
      assessmentComponentId: string;
      scores: { studentEnrollmentId: string; rawScore: number }[];
    }) => {
      const res = await fetch('/api/v1/teacher/marks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to save draft marks.'));
      }
      return await res.json();
    },
    [],
  );

  /** Saves every cell of the gradebook at once; a null rawScore clears a mark that was not entered. */
  const saveAllDraftMarks = useCallback(
    async (payload: {
      examinationId: string;
      sectionId: string;
      subjectId: string;
      entries: { studentEnrollmentId: string; assessmentComponentId: string; rawScore: number | null }[];
    }): Promise<{ saved: number; cleared: number; students: number }> => {
      const res = await fetch('/api/v1/teacher/marks/all', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to save the marks.'));
      }
      return await res.json();
    },
    [],
  );

  const submitMarks = useCallback(
    async (payload: { examinationId: string; sectionId: string; subjectId: string }) => {
      const res = await fetch('/api/v1/teacher/marks/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to submit marks for moderation.'));
      }
      return await res.json();
    },
    [],
  );

  const createAssignment = useCallback(
    (payload: {
      teacherAssignmentId: string;
      termId?: string;
      title: string;
      instructions: string;
      maxScore: number;
      dueAt: string;
      allowLate?: boolean;
      status?: 'Draft' | 'Published';
    }) => postJson('/api/v1/teacher/assignments', payload),
    [postJson],
  );

  const gradeSubmission = useCallback(
    (
      submissionId: string,
      payload: {
        score?: number | null;
        comment?: string;
        action?: 'Graded' | 'ReturnForResubmission';
        syncToGradebook?: boolean;
      },
    ) => postJson(`/api/v1/teacher/submissions/${submissionId}/grade`, payload),
    [postJson],
  );

  const createLessonPlan = useCallback(
    (payload: {
      teacherAssignmentId: string;
      weekNumber: number;
      title: string;
      objectives: string;
      materialsSummary?: string;
      submitNow?: boolean;
    }) => postJson('/api/v1/teacher/lessons', payload),
    [postJson],
  );

  const submitLessonPlan = useCallback(
    (lessonId: string) => postJson(`/api/v1/teacher/lessons/${lessonId}/submit`, {}),
    [postJson],
  );

  const addPastoralNote = useCallback(
    (payload: { studentEnrollmentId: string; noteType: string; summary: string; isConfidential?: boolean }) =>
      postJson('/api/v1/teacher/students', payload),
    [postJson],
  );

  const updateProfileContact = useCallback(
    (phone: string) => postJson('/api/v1/teacher/profile', { phone }, 'PUT'),
    [postJson],
  );

  const uploadMaterial = useCallback(
    async (formData: FormData) => {
      const res = await fetch('/api/v1/teacher/materials', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to upload teaching material.'));
      }
      const data = await res.json();
      void refresh(true, true); // confirmed by the server: reload in the background
      return data;
    },
    [refresh],
  );

  const updateMaterial = useCallback(
    async (id: string, formData: FormData) => {
      const res = await fetch(`/api/v1/teacher/materials/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to update teaching material.'));
      }
      const data = await res.json();
      void refresh(true, true); // confirmed by the server: reload in the background
      return data;
    },
    [refresh],
  );

  const attachAssignmentMaterial = useCallback(
    async (assignmentId: string, formData: FormData) => {
      const res = await fetch(`/api/v1/teacher/assignments/${encodeURIComponent(assignmentId)}/attachment`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to upload supporting file for assignment.'));
      }
      const data = await res.json();
      void refresh(true, true); // confirmed by the server: reload in the background
      return data;
    },
    [refresh],
  );

  const updateAssignmentStatus = useCallback(
    async (assignmentId: string, status: 'Draft' | 'Published' | 'Closed') => {
      const res = await fetch(`/api/v1/teacher/assignments/${encodeURIComponent(assignmentId)}/status`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to update assignment status.'));
      }
      const data = await res.json();
      void refresh(true, true); // confirmed by the server: reload in the background
      return data;
    },
    [refresh],
  );

  const requestCorrection = useCallback(
    async (payload: {
      resultPublicationId: string;
      studentEnrollmentId: string;
      subjectId: string;
      proposedScore: number;
      reason: string;
    }) => {
      const res = await fetch('/api/v1/teacher/marks/correction-request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to submit correction request.'));
      }
      return await res.json();
    },
    [],
  );

  return {
    loading,
    error,
    refresh,
    overview,
    timetable,
    timetableConflicts,
    teacherAssignments,
    coursework,
    submissions,
    lessonPlans,
    materials,
    students,
    profile,
    loadSubmissions,
    loadGradebook,
    peekGradebook,
    saveDraftMarks,
    saveAllDraftMarks,
    submitMarks,
    requestCorrection,
    createAssignment,
    attachAssignmentMaterial,
    updateAssignmentStatus,
    gradeSubmission,
    createLessonPlan,
    submitLessonPlan,
    uploadMaterial,
    updateMaterial,
    addPastoralNote,
    updateProfileContact,
  };
}

// One store per role section (mounted by the role's layout); see shared-role-store.tsx.
const sharedTeacherStore = createSharedRoleStore(useTeacherStoreState, (store) => void store.refresh(true, true), {
  domains: ['academics', 'results', 'students', 'notifications'],
  refresh: (store) => void store.refresh(true, true),
}, '/teacher');
export const TeacherStoreProvider = sharedTeacherStore.Provider;
export const useTeacherStore = sharedTeacherStore.useStore;
