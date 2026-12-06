'use client';

import { useState, useEffect, useCallback } from 'react';
import { extractApiError } from './api-error';
import { createSectionLoader, onDataRetry } from './section-loader';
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
  };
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
  assignmentTitle: string;
  maxScore: number;
  sectionName: string;
  subjectName: string;
  academicYearName?: string;
  studentCode: string;
  studentName: string;
  versionNo: number;
  submittedAt: string;
  isLate: boolean;
  notes?: string | null;
  status: 'Pending Review' | 'Graded';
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
  examinations: { id: string; name: string; status: string; gradeId: string }[];
  activeExaminationId: string | null;
  components: { id: string; name: string; maxScore: number; weightPercent: number }[];
  roster: {
    studentEnrollmentId: string;
    studentCode: string;
    studentName: string;
    scoresByComponent: Record<string, { rawScore: number; status: string }>;
    weightedTotal: number;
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

function useTeacherStoreState(enabled = true) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<TeacherOverviewData | null>(null);
  const [timetable, setTimetable] = useState<TeacherScheduleSlot[]>([]);
  const [timetableConflicts, setTimetableConflicts] = useState<TeacherTimetableConflict[]>([]);
  const [coursework, setCoursework] = useState<TeacherCourseworkItem[]>([]);
  const [teacherAssignments, setTeacherAssignments] = useState<TeacherAssignmentSummary[]>([]);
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

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const sections = createSectionLoader('teacher');
    try {
      const [ovRes, ttRes, asgRes, subRes, lpRes, matRes, stuRes, profRes] = await Promise.all([
        sections.fetch('/api/v1/teacher/overview', 'Overview'),
        sections.fetch('/api/v1/teacher/timetable', 'Timetable'),
        sections.fetch('/api/v1/teacher/assignments', 'Assignments'),
        sections.fetch('/api/v1/teacher/submissions', 'Submissions'),
        sections.fetch('/api/v1/teacher/lessons', 'Lessons'),
        sections.fetch('/api/v1/teacher/materials', 'Materials'),
        sections.fetch('/api/v1/teacher/students', 'Students'),
        sections.fetch('/api/v1/teacher/profile', 'Profile'),
      ]);

      if (!ovRes.ok) {
        setError(await extractApiError(ovRes, 'Unable to load Teacher workspace data.'));
      } else {
        const ovData = await ovRes.json();
        setOverview(ovData);
        if (Array.isArray(ovData?.assignments)) {
          setTeacherAssignments(ovData.assignments);
        }
      }

      if (ttRes.ok) {
        const ttData = await ttRes.json();
        if (Array.isArray(ttData)) {
          setTimetable(ttData);
          setTimetableConflicts([]);
        } else if (Array.isArray(ttData?.slots)) {
          setTimetable(ttData.slots);
          setTimetableConflicts(Array.isArray(ttData?.conflicts) ? ttData.conflicts : []);
        }
      }

      if (asgRes.ok) {
        const asgData = await asgRes.json();
        if (Array.isArray(asgData?.coursework)) setCoursework(asgData.coursework);
        if (Array.isArray(asgData?.teacherAssignments)) {
          setTeacherAssignments(asgData.teacherAssignments);
        }
      }

      if (subRes.ok) {
        const subData = await subRes.json();
        if (Array.isArray(subData)) setSubmissions(subData);
      }

      if (lpRes.ok) {
        const lpData = await lpRes.json();
        if (Array.isArray(lpData?.lessonPlans)) setLessonPlans(lpData.lessonPlans);
      }

      if (matRes.ok) {
        const matData = await matRes.json();
        if (Array.isArray(matData)) setMaterials(matData);
      }

      if (stuRes.ok) {
        const stuData = await stuRes.json();
        if (Array.isArray(stuData?.students)) setStudents(stuData.students);
      }

      if (profRes.ok) {
        setProfile(await profRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to synchronize Teacher portal.');
    } finally {
      await sections.report();
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return onDataRetry('teacher', () => void refresh());
  }, [refresh, enabled]);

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
      await refresh();
      return data;
    },
    [refresh],
  );

  const loadGradebook = useCallback(
    async (params?: { examinationId?: string; sectionId?: string; subjectId?: string }): Promise<TeacherGradebookData> => {
      const sp = new URLSearchParams();
      if (params?.examinationId) sp.set('examinationId', params.examinationId);
      if (params?.sectionId) sp.set('sectionId', params.sectionId);
      if (params?.subjectId) sp.set('subjectId', params.subjectId);
      const q = sp.toString();
      const res = await fetch(`/api/v1/teacher/marks${q ? `?${q}` : ''}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Unable to load classroom gradebook.'));
      }
      return await res.json();
    },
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
      title: string;
      instructions: string;
      maxScore: number;
      dueAt: string;
      allowLate?: boolean;
    }) => postJson('/api/v1/teacher/assignments', payload),
    [postJson],
  );

  const gradeSubmission = useCallback(
    (submissionId: string, payload: { score: number; comment?: string }) =>
      postJson(`/api/v1/teacher/submissions/${submissionId}/grade`, payload),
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
      await refresh();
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
      await refresh();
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
      await refresh();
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
      await refresh();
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
    loadGradebook,
    saveDraftMarks,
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
const sharedTeacherStore = createSharedRoleStore(useTeacherStoreState, (store) => void store.refresh());
export const TeacherStoreProvider = sharedTeacherStore.Provider;
export const useTeacherStore = sharedTeacherStore.useStore;
