'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useEffect, useCallback } from 'react';
import {
  DepartmentHeadProfile,
  MarkBatchModerationItem,
  CurriculumSyllabusItem,
  LessonPlanReviewItem,
  DepartmentFacultyMember,
  DeptHeadMetrics,
} from './depthead-data';

const STORAGE_KEY = 'mafed_depthead_store_v1';

const EMPTY_DEPARTMENT_HEAD_PROFILE: DepartmentHeadProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  departmentName: '',
  supervisedSubjects: [],
  facultyCount: 0,
  academicYear: '',
  authorityStatement: '',
};

const EMPTY_DEPT_HEAD_METRICS: DeptHeadMetrics = {
  totalDepartmentStudents: 0,
  pendingModerationBatches: 0,
  curriculumCoverageAvgPct: 0,
  activeFacultyMembers: 0,
  departmentGpa: 0,
  approvedLessonPlansCount: 0,
};

interface DeptHeadStoreState {
  profile: DepartmentHeadProfile;
  moderationBatches: MarkBatchModerationItem[];
  syllabi: CurriculumSyllabusItem[];
  lessonPlanReviews: LessonPlanReviewItem[];
  faculty: DepartmentFacultyMember[];
  metrics: DeptHeadMetrics;
}

export function useDeptHeadStore() {
  const [state, setState] = useState<DeptHeadStoreState>({
    profile: EMPTY_DEPARTMENT_HEAD_PROFILE,
    moderationBatches: [],
    syllabi: [],
    lessonPlanReviews: [],
    faculty: [],
    metrics: EMPTY_DEPT_HEAD_METRICS,
  });

  const [isLoaded, setIsLoaded] = useState(false);

  // Hydrate from localStorage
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
      // Keep empty cache state when storage is unavailable
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const persistState = useCallback((updater: (prev: DeptHeadStoreState) => DeptHeadStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // SSR
      }
      return next;
    });
  }, []);

  /**
   * WF-06 / BR-005 / IC-05: Moderate mark batch.
   * Approves (VERIFIED) or returns for revision (RETURNED_FOR_REVISION).
   */
  const moderateBatch = useCallback(
    (
      batchId: string,
      decision: 'VERIFIED' | 'RETURNED_FOR_REVISION',
      notes?: string
    ) => {
      persistState((prev) => {
        const updatedBatches = prev.moderationBatches.map((batch) => {
          if (batch.id === batchId) {
            return {
              ...batch,
              status: decision,
              moderatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              moderatorNotes: notes || (decision === 'VERIFIED' ? 'Mark distribution verified under BR-005.' : 'Revision required on assessment weighting.'),
            };
          }
          return batch;
        });

        const pending = updatedBatches.filter((b) => b.status === 'PENDING_MODERATION').length;

        return {
          ...prev,
          moderationBatches: updatedBatches,
          metrics: {
            ...prev.metrics,
            pendingModerationBatches: pending,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * MOD-06: Review and approve/return weekly lesson plans.
   */
  const reviewLessonPlan = useCallback(
    (
      planId: string,
      decision: 'APPROVED' | 'NEEDS_REVISION',
      feedback?: string
    ) => {
      persistState((prev) => ({
        ...prev,
        lessonPlanReviews: prev.lessonPlanReviews.map((p) =>
          p.id === planId
            ? {
                ...p,
                status: decision,
                feedbackNotes: feedback || 'Complies with Ethiopian MOE syllabus standards.',
              }
            : p
        ),
        metrics: {
          ...prev.metrics,
          approvedLessonPlansCount:
            decision === 'APPROVED'
              ? prev.metrics.approvedLessonPlansCount + 1
              : prev.metrics.approvedLessonPlansCount,
        },
      }));
    },
    [persistState]
  );

  /**
   * MOD-06: Update syllabus completion progress.
   */
  const updateSyllabusCoverage = useCallback(
    (syllabusId: string, completedUnits: number) => {
      persistState((prev) => ({
        ...prev,
        syllabi: prev.syllabi.map((s) => {
          if (s.id === syllabusId) {
            const coverage = Math.round((completedUnits / s.totalUnits) * 100);
            return {
              ...s,
              completedUnits,
              coveragePct: coverage,
              status: coverage >= 50 ? ('ON_TRACK' as const) : ('BEHIND_SCHEDULE' as const),
            };
          }
          return s;
        }),
      }));
    },
    [persistState]
  );

  /**
   * Update department head profile
   */
  const updateProfile = useCallback(
    (patch: Partial<DepartmentHeadProfile>) => {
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
    moderationBatches: state.moderationBatches,
    syllabi: state.syllabi,
    lessonPlanReviews: state.lessonPlanReviews,
    faculty: state.faculty,
    metrics: state.metrics,
    moderateBatch,
    reviewLessonPlan,
    updateSyllabusCoverage,
    updateProfile,
  };
}
