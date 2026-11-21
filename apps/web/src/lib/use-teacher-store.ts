'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  TeacherProfile,
  TimetableSlot,
  AttendanceRecord,
  GradebookEntry,
  TeacherAssignment,
  StudentSubmission,
  LessonPlan,
  TeacherMetrics,
  INITIAL_TEACHER_PROFILE,
  INITIAL_TIMETABLE_SLOTS,
  INITIAL_ATTENDANCE_RECORDS,
  INITIAL_GRADEBOOK_ENTRIES,
  INITIAL_TEACHER_ASSIGNMENTS,
  INITIAL_STUDENT_SUBMISSIONS,
  INITIAL_LESSON_PLANS,
  INITIAL_TEACHER_METRICS,
} from './teacher-data';

const STORAGE_KEY = 'mafed_teacher_store_v1';

interface TeacherStoreState {
  profile: TeacherProfile;
  timetable: TimetableSlot[];
  attendance: AttendanceRecord[];
  gradebook: GradebookEntry[];
  assignments: TeacherAssignment[];
  submissions: StudentSubmission[];
  lessonPlans: LessonPlan[];
  metrics: TeacherMetrics;
}

function calculateLetterGrade(total: number): string {
  if (total >= 90) return 'A+';
  if (total >= 85) return 'A';
  if (total >= 80) return 'A-';
  if (total >= 75) return 'B+';
  if (total >= 70) return 'B';
  if (total >= 65) return 'C+';
  if (total >= 60) return 'C';
  if (total >= 50) return 'D';
  return 'F';
}

export function useTeacherStore() {
  const [state, setState] = useState<TeacherStoreState>({
    profile: INITIAL_TEACHER_PROFILE,
    timetable: INITIAL_TIMETABLE_SLOTS,
    attendance: INITIAL_ATTENDANCE_RECORDS,
    gradebook: INITIAL_GRADEBOOK_ENTRIES,
    assignments: INITIAL_TEACHER_ASSIGNMENTS,
    submissions: INITIAL_STUDENT_SUBMISSIONS,
    lessonPlans: INITIAL_LESSON_PLANS,
    metrics: INITIAL_TEACHER_METRICS,
  });

  const [isLoaded, setIsLoaded] = useState(false);

  // Hydrate from localStorage on client mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setState((prev) => ({
          ...prev,
          ...parsed,
        }));
      }
    } catch {
      // Fallback to initial seed
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // Persist to localStorage on mutation
  const persistState = useCallback((updater: (prev: TeacherStoreState) => TeacherStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // SSR or quota exceeded
      }
      return next;
    });
  }, []);

  /**
   * MOD-05 / BR-010: Record period attendance for class section.
   * Auto-flags parent notification when student is ABSENT.
   */
  const recordAttendance = useCallback(
    (records: Array<{
      studentCode: string;
      studentName: string;
      gradeSection: string;
      status: AttendanceRecord['status'];
      remarks?: string;
    }>) => {
      const today = new Date().toISOString().split('T')[0] ?? '';
      const newRecords: AttendanceRecord[] = records.map((r, idx) => ({
        id: `att-${Date.now()}-${idx}`,
        date: today,
        periodNumber: 1,
        gradeSection: r.gradeSection,
        studentCode: r.studentCode,
        studentName: r.studentName,
        status: r.status,
        remarks: r.remarks,
        notifiedParent: r.status === 'ABSENT', // BR-010: absence triggers automated notification to parent portal
      }));

      persistState((prev) => ({
        ...prev,
        attendance: [...newRecords, ...prev.attendance],
      }));

      return newRecords;
    },
    [persistState]
  );

  /**
   * MOD-08 / BR-004: Update raw continuous assessment scores (/20, /30, /50).
   * Automatically recomputes totalScore (/100) and letterGrade.
   */
  const updateScore = useCallback(
    (
      entryId: string,
      field: 'assignmentScore' | 'midtermScore' | 'finalExamScore',
      value: number
    ) => {
      persistState((prev) => {
        const updated = prev.gradebook.map((entry) => {
          if (entry.id === entryId) {
            // Cannot edit if already moderated or published
            if (entry.moderationStatus !== 'DRAFT') {
              return entry;
            }

            const updatedFields = {
              ...entry,
              [field]: value,
              lastUpdated: new Date().toISOString().split('T')[0] ?? '',
            };

            const total =
              updatedFields.assignmentScore +
              updatedFields.midtermScore +
              updatedFields.finalExamScore;

            return {
              ...updatedFields,
              totalScore: total,
              letterGrade: calculateLetterGrade(total),
            };
          }
          return entry;
        });

        return {
          ...prev,
          gradebook: updated,
        };
      });
    },
    [persistState]
  );

  /**
   * WF-06 / BR-005: Submit gradebook batch to Department Head for moderation review.
   * Locks the entries from further teacher modification.
   */
  const submitGradebookBatch = useCallback(
    (gradeSection: string) => {
      persistState((prev) => ({
        ...prev,
        gradebook: prev.gradebook.map((entry) =>
          entry.gradeSection === gradeSection && entry.moderationStatus === 'DRAFT'
            ? {
                ...entry,
                moderationStatus: 'SUBMITTED_TO_DEPT_HEAD' as const,
                lastUpdated: new Date().toISOString().split('T')[0] ?? '',
              }
            : entry
        ),
      }));
    },
    [persistState]
  );

  /**
   * MOD-07: Create and publish coursework homework/assignment.
   */
  const createAssignment = useCallback(
    (data: {
      title: string;
      gradeSection: string;
      subject: string;
      maxScore: number;
      dueDate: string;
      description: string;
    }) => {
      const randNum = Math.floor(100 + Math.random() * 900);
      const newAssignment: TeacherAssignment = {
        id: `asn-${Date.now()}`,
        assignmentCode: `ASN-2026-M${randNum}`,
        title: data.title,
        gradeSection: data.gradeSection,
        subject: data.subject,
        maxScore: data.maxScore,
        dueDate: data.dueDate,
        assignedDate: new Date().toISOString().split('T')[0] ?? '',
        status: 'ACTIVE',
        submissionCount: 0,
        totalStudents: 32,
        description: data.description,
      };

      persistState((prev) => ({
        ...prev,
        assignments: [newAssignment, ...prev.assignments],
        metrics: {
          ...prev.metrics,
          pendingAssignmentGrading: prev.metrics.pendingAssignmentGrading + 1,
        },
      }));

      return newAssignment;
    },
    [persistState]
  );

  /**
   * Grade student coursework submission with numerical score and qualitative feedback
   */
  const gradeSubmission = useCallback(
    (submissionId: string, grade: number, feedback: string) => {
      persistState((prev) => ({
        ...prev,
        submissions: prev.submissions.map((sub) =>
          sub.id === submissionId
            ? {
                ...sub,
                status: 'GRADED' as const,
                grade,
                feedback,
              }
            : sub
        ),
      }));
    },
    [persistState]
  );

  /**
   * MOD-06: Create and submit lesson plan aligned with Ethiopian MOE syllabus.
   */
  const createLessonPlan = useCallback(
    (data: {
      weekNumber: number;
      topic: string;
      gradeSection: string;
      learningObjectives: string[];
      moeStandard: string;
    }) => {
      const randNum = Math.floor(10 + Math.random() * 90);
      const newPlan: LessonPlan = {
        id: `lp-${Date.now()}`,
        lessonCode: `LP-MATH-${data.gradeSection.replace(/\s+/g, '')}-W${data.weekNumber}-${randNum}`,
        weekNumber: data.weekNumber,
        topic: data.topic,
        gradeSection: data.gradeSection,
        learningObjectives: data.learningObjectives,
        moeStandard: data.moeStandard,
        status: 'In_Progress',
      };

      persistState((prev) => ({
        ...prev,
        lessonPlans: [newPlan, ...prev.lessonPlans],
      }));

      return newPlan;
    },
    [persistState]
  );

  /**
   * Update teacher contact and bio information
   */
  const updateProfile = useCallback(
    (patch: Partial<TeacherProfile>) => {
      persistState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
        },
      }));
    },
    [persistState]
  );

  return {
    state,
    isLoaded,
    profile: state.profile,
    timetable: state.timetable,
    attendance: state.attendance,
    gradebook: state.gradebook,
    assignments: state.assignments,
    submissions: state.submissions,
    lessonPlans: state.lessonPlans,
    metrics: state.metrics,
    recordAttendance,
    updateScore,
    submitGradebookBatch,
    createAssignment,
    gradeSubmission,
    createLessonPlan,
    updateProfile,
  };
}
