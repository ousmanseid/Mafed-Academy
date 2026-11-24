'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useEffect, useCallback } from 'react';
import {
  GradeHeadProfile,
  DisciplinaryCaseItem,
  CohortSectionSummary,
  AcademicProbationItem,
  AttendanceInterventionItem,
  HousePointsItem,
  ParentConferenceItem,
  GradeHeadMetrics,
} from './gradehead-data';

const STORAGE_KEY = 'mafed_gradehead_store_v1';

const EMPTY_GRADE_HEAD_PROFILE: GradeHeadProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  assignedGrade: '',
  cohortSections: [],
  totalCohortStudents: 0,
  academicYear: '',
  authorityStatement: '',
};

const EMPTY_GRADE_HEAD_METRICS: GradeHeadMetrics = {
  totalStudents: 0,
  totalSections: 0,
  averageCohortAttendance: 0,
  activeProbationCount: 0,
  openDisciplinaryCases: 0,
  scheduledConferences: 0,
  cohortGpa: 0,
};

interface GradeHeadStoreState {
  profile: GradeHeadProfile;
  cases: DisciplinaryCaseItem[];
  sections: CohortSectionSummary[];
  probationList: AcademicProbationItem[];
  attendanceInterventions: AttendanceInterventionItem[];
  houses: HousePointsItem[];
  conferences: ParentConferenceItem[];
  metrics: GradeHeadMetrics;
}

export function useGradeHeadStore() {
  const [state, setState] = useState<GradeHeadStoreState>({
    profile: EMPTY_GRADE_HEAD_PROFILE,
    cases: [],
    sections: [],
    probationList: [],
    attendanceInterventions: [],
    houses: [],
    conferences: [],
    metrics: EMPTY_GRADE_HEAD_METRICS,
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
      // Fallback
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const persistState = useCallback((updater: (prev: GradeHeadStoreState) => GradeHeadStoreState) => {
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
   * MOD-09 / WF-08 / BR-016: Log a new disciplinary incident
   */
  const logDisciplinaryCase = useCallback(
    (caseData: Omit<DisciplinaryCaseItem, 'id' | 'caseNumber' | 'reportedAt'>) => {
      persistState((prev) => {
        const randNum = Math.floor(100 + Math.random() * 900);
        const newCase: DisciplinaryCaseItem = {
          ...caseData,
          id: `case-${Date.now()}`,
          caseNumber: `DISC-2026-${randNum}`,
          reportedAt: 'Just now',
        };

        const updatedCases = [newCase, ...prev.cases];
        const openCount = updatedCases.filter((c) => c.status !== 'RESOLVED').length;

        return {
          ...prev,
          cases: updatedCases,
          metrics: {
            ...prev.metrics,
            openDisciplinaryCases: openCount,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Conclude or update status of disciplinary case
   */
  const updateCaseStatus = useCallback(
    (
      id: string,
      status: DisciplinaryCaseItem['status'],
      hearingNotes?: string,
      restorativeOutcome?: string
    ) => {
      persistState((prev) => {
        const updatedCases = prev.cases.map((c) => {
          if (c.id === id) {
            return {
              ...c,
              status,
              hearingNotes: hearingNotes ?? c.hearingNotes,
              restorativeOutcome: restorativeOutcome ?? c.restorativeOutcome,
            };
          }
          return c;
        });

        const openCount = updatedCases.filter((c) => c.status !== 'RESOLVED').length;

        return {
          ...prev,
          cases: updatedCases,
          metrics: {
            ...prev.metrics,
            openDisciplinaryCases: openCount,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Escalate Level 3 case to School Director (ACT-03)
   */
  const escalateToDirector = useCallback(
    (id: string, notes: string) => {
      persistState((prev) => {
        const updatedCases = prev.cases.map((c) => {
          if (c.id === id) {
            return {
              ...c,
              status: 'ESCALATED_TO_DIRECTOR' as const,
              severity: 'LEVEL_3_SUSPENSION_REVIEW' as const,
              hearingNotes: notes,
            };
          }
          return c;
        });

        return {
          ...prev,
          cases: updatedCases,
        };
      });
    },
    [persistState]
  );

  /**
   * MOD-05 / BR-010: Flag chronic absenteeism intervention
   */
  const flagAttendanceIntervention = useCallback(
    (data: Omit<AttendanceInterventionItem, 'id' | 'flaggedDate'>) => {
      persistState((prev) => {
        const newItem: AttendanceInterventionItem = {
          ...data,
          id: `att-${Date.now()}`,
          flaggedDate: new Date().toISOString().split('T')[0] ?? '',
        };

        return {
          ...prev,
          attendanceInterventions: [newItem, ...prev.attendanceInterventions],
        };
      });
    },
    [persistState]
  );

  /**
   * Update attendance intervention status
   */
  const updateAttendanceStatus = useCallback(
    (id: string, status: AttendanceInterventionItem['interventionStatus']) => {
      persistState((prev) => ({
        ...prev,
        attendanceInterventions: prev.attendanceInterventions.map((item) =>
          item.id === id ? { ...item, interventionStatus: status } : item
        ),
      }));
    },
    [persistState]
  );

  /**
   * MOD-13: Award or deduct house points
   */
  const awardHousePoints = useCallback(
    (houseId: string, pointsDelta: number, reason: string) => {
      persistState((prev) => {
        const updatedHouses = prev.houses.map((h) => {
          if (h.houseId === houseId) {
            return {
              ...h,
              totalPoints: h.totalPoints + pointsDelta,
              grade11Points: h.grade11Points + pointsDelta,
              recentMerit: `${pointsDelta >= 0 ? '+' : ''}${pointsDelta} points: ${reason}`,
            };
          }
          return h;
        });

        return {
          ...prev,
          houses: updatedHouses,
        };
      });
    },
    [persistState]
  );

  /**
   * MOD-11: Schedule parent conference
   */
  const scheduleConference = useCallback(
    (confData: Omit<ParentConferenceItem, 'id' | 'conferenceId'>) => {
      persistState((prev) => {
        const randNum = Math.floor(100 + Math.random() * 900);
        const newConf: ParentConferenceItem = {
          ...confData,
          id: `conf-${Date.now()}`,
          conferenceId: `CONF-2026-${randNum}`,
        };

        const updatedConfs = [newConf, ...prev.conferences];
        const scheduled = updatedConfs.filter((c) => c.status === 'SCHEDULED').length;

        return {
          ...prev,
          conferences: updatedConfs,
          metrics: {
            ...prev.metrics,
            scheduledConferences: scheduled,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Update parent conference status
   */
  const updateConferenceStatus = useCallback(
    (id: string, status: ParentConferenceItem['status'], outcome?: string) => {
      persistState((prev) => {
        const updatedConfs = prev.conferences.map((c) =>
          c.id === id ? { ...c, status, outcomeAgreement: outcome ?? c.outcomeAgreement } : c
        );
        const scheduled = updatedConfs.filter((c) => c.status === 'SCHEDULED').length;

        return {
          ...prev,
          conferences: updatedConfs,
          metrics: {
            ...prev.metrics,
            scheduledConferences: scheduled,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Update academic probation status or action plan
   */
  const updateProbationPlan = useCallback(
    (id: string, actionPlan: string, status: AcademicProbationItem['status']) => {
      persistState((prev) => {
        const updatedList = prev.probationList.map((p) =>
          p.id === id ? { ...p, actionPlan, status } : p
        );
        const activeCount = updatedList.filter((p) => p.status === 'ACTIVE').length;

        return {
          ...prev,
          probationList: updatedList,
          metrics: {
            ...prev.metrics,
            activeProbationCount: activeCount,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Update Grade Head Profile
   */
  const updateProfile = useCallback(
    (patch: Partial<GradeHeadProfile>) => {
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
    isLoaded,
    profile: state.profile,
    cases: state.cases,
    sections: state.sections,
    probationList: state.probationList,
    attendanceInterventions: state.attendanceInterventions,
    houses: state.houses,
    conferences: state.conferences,
    metrics: state.metrics,
    logDisciplinaryCase,
    updateCaseStatus,
    escalateToDirector,
    flagAttendanceIntervention,
    updateAttendanceStatus,
    awardHousePoints,
    scheduleConference,
    updateConferenceStatus,
    updateProbationPlan,
    updateProfile,
  };
}
