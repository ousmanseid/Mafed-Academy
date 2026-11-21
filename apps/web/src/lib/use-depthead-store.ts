'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  DepartmentHeadProfile,
  MarkBatchModerationItem,
  CurriculumSyllabusItem,
  LessonPlanReviewItem,
  DepartmentFacultyMember,
  DeptHeadMetrics,
  INITIAL_DEPT_HEAD_PROFILE,
  INITIAL_MODERATION_BATCHES,
  INITIAL_CURRICULUM_SYLLABI,
  INITIAL_LESSON_PLAN_REVIEWS,
  INITIAL_DEPARTMENT_FACULTY,
  INITIAL_DEPT_HEAD_METRICS,
} from './depthead-data';

const STORAGE_KEY = 'mafed_depthead_store_v1';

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
    profile: INITIAL_DEPT_HEAD_PROFILE,
    moderationBatches: INITIAL_MODERATION_BATCHES,
    syllabi: INITIAL_CURRICULUM_SYLLABI,
    lessonPlanReviews: INITIAL_LESSON_PLAN_REVIEWS,
    faculty: INITIAL_DEPARTMENT_FACULTY,
    metrics: INITIAL_DEPT_HEAD_METRICS,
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
      // Fallback to initial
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
