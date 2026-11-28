'use client';

import { useState, useEffect, useCallback } from 'react';
import { extractApiError } from './api-error';

export interface TeacherAssignmentSummary {
  id: string;
  employeeId: string;
  academicYearId: string;
  academicYearName: string;
  sectionId: string;
  sectionName: string;
  gradeId: string | null;
  gradeName: string | null;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string | null;
  departmentName: string | null;
  assignmentRole: string;
  enrolledStudentsCount: number;
}

export interface TeacherScheduleSlot {
  id: string;
  dayOfWeek?: number;
  periodNo: number;
  subjectName: string;
  subjectCode?: string;
  sectionName: string;
  roomCode: string;
  building: string;
  startTime: string;
  endTime: string;
  termName?: string;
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
  };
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
  sectionName: string;
  subjectName: string;
  title: string;
  instructions: string;
  maxScore: number;
  dueAt: string;
  allowLate: boolean;
  status: string;
  submissionsCount: number;
  gradedCount: number;
  pendingCount: number;
}

export interface TeacherSubmissionItem {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  maxScore: number;
  sectionName: string;
  subjectName: string;
  studentCode: string;
  studentName: string;
  versionNo: number;
  submittedAt: string;
  isLate: boolean;
  notes?: string | null;
  status: 'Pending Review' | 'Graded';
  score: number | null;
  comment: string | null;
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
  submissions: {
    id: string;
    status: string;
    submittedAt?: string | null;
    approvals: { decision: string; comments?: string | null; approvalStage: string }[];
  }[];
}

export function useTeacherStore() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<TeacherOverviewData | null>(null);
  const [timetable, setTimetable] = useState<TeacherScheduleSlot[]>([]);
  const [coursework, setCoursework] = useState<TeacherCourseworkItem[]>([]);
  const [teacherAssignments, setTeacherAssignments] = useState<TeacherAssignmentSummary[]>([]);
  const [submissions, setSubmissions] = useState<TeacherSubmissionItem[]>([]);
  const [lessonPlans, setLessonPlans] = useState<TeacherLessonPlanItem[]>([]);
  const [students, setStudents] = useState<TeacherStudentItem[]>([]);
  const [profile, setProfile] = useState<{
    employeeId: string;
    employeeCode: string;
    fullName: string;
    email: string;
    phone: string;
    hireDate: string;
    employmentStatus: string;
    assignments: TeacherAssignmentSummary[];
    appointments: { id: string; appointmentType: string; startDate: string; endDate: string; status: string }[];
  } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, ttRes, asgRes, subRes, lpRes, stuRes, profRes] = await Promise.all([
        fetch('/api/v1/teacher/overview', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/teacher/timetable', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/teacher/assignments', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/teacher/submissions', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/teacher/lessons', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/teacher/students', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/teacher/profile', { cache: 'no-store', credentials: 'include' }),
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
        if (Array.isArray(ttData)) setTimetable(ttData);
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
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  return {
    loading,
    error,
    refresh,
    overview,
    timetable,
    teacherAssignments,
    coursework,
    submissions,
    lessonPlans,
    students,
    profile,
    loadGradebook,
    saveDraftMarks,
    submitMarks,
    createAssignment,
    gradeSubmission,
    createLessonPlan,
    submitLessonPlan,
    addPastoralNote,
    updateProfileContact,
  };
}
