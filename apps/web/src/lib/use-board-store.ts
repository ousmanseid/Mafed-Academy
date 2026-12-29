'use client';

// ZERO-MOCK: every figure and record shown on the board console is hydrated from the API.
// Nothing is counted, ratified or invented in the browser.

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { expireClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
import { announceDataLoad, onDataRetry } from './section-loader';
import { createSharedRoleStore } from './shared-role-store';
import { extractApiError } from './api-error';
import { fetchAuthMe } from './auth-me';
import {
  FiduciaryQuarterSummary,
  AcademicStrategicBenchmark,
  BoardResolutionItem,
  ExpulsionEscalationCase,
  CapitalExpansionProject,
  AccreditationComplianceItem,
  BoardEnrollment,
} from './board-data';

const EMPTY_ACCREDITATION_STANDING: AccreditationComplianceItem = {
  regulatoryBody: '',
  licenseNumber: '',
  // Union-typed field: RENEWAL_PENDING is the neutral "not yet confirmed" state.
  standing: 'RENEWAL_PENDING',
  lastInspectionDate: '',
  nextRenewalDate: '',
  inspectionLeadOfficer: '',
  statutoryConditions: [],
};

/** Decision types accepted by POST /governance/decisions (RecordGovernanceDecisionDto). */
export type GovernanceDecisionType = 'PolicyApproval' | 'AccountRestriction' | 'Expulsion' | 'General';

export type ExpulsionOutcome = 'RATIFIED_EXPULSION' | 'COMMUTED_TO_SUSPENSION' | 'DISMISSED';

export const EXPULSION_OUTCOME_LABELS: Record<ExpulsionOutcome, string> = {
  RATIFIED_EXPULSION: 'Board ratifies expulsion',
  COMMUTED_TO_SUSPENSION: 'Board commutes to suspension',
  DISMISSED: 'Board dismisses the expulsion recommendation',
};

export interface BoardActionResult {
  ok: boolean;
  error?: string;
}

interface RawDisciplinaryCase {
  caseId: string;
  studentId: string;
  studentName: string;
  severity: string;
  caseStatus: string;
  incidentSummary: string;
  recordedAt: string;
}

interface BoardStoreState {
  fiduciary: FiduciaryQuarterSummary[];
  benchmarks: AcademicStrategicBenchmark[];
  resolutions: BoardResolutionItem[];
  cases: RawDisciplinaryCase[];
  projects: CapitalExpansionProject[];
  accreditation: AccreditationComplianceItem;
  enrollment: BoardEnrollment | null;
}

function asList(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function day(value: unknown): string {
  return value ? String(value).slice(0, 10) : '';
}

function categoryFor(decisionType: string): BoardResolutionItem['category'] {
  if (decisionType === 'PolicyApproval') return 'POLICY';
  if (decisionType === 'Expulsion') return 'EXPULSION';
  return 'GENERAL';
}

function getBoardSlices(pathname: string | null): string[] {
  if (!pathname) return ['overview', 'decisions', 'cases'];
  if (pathname.startsWith('/board/fiduciary')) return ['overview'];
  if (pathname.startsWith('/board/academics')) return ['overview'];
  if (pathname.startsWith('/board/governance')) return ['decisions'];
  if (pathname.startsWith('/board/policies')) return ['decisions'];
  if (pathname.startsWith('/board/expulsions')) return ['cases', 'decisions'];
  if (pathname.startsWith('/board/accreditation')) return ['overview'];
  if (pathname.startsWith('/board/strategic')) return [];
  return ['overview', 'decisions', 'cases'];
}

function useBoardStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const [state, setState] = useState<BoardStoreState>({
    fiduciary: [],
    benchmarks: [],
    resolutions: [],
    cases: [],
    projects: [],
    accreditation: EMPTY_ACCREDITATION_STANDING,
    enrollment: null,
  });

  const [feedbackNotice, setFeedbackNoticeState] = useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Pages whose first load has finished. Tracked per page, so a page that is still loading never says it is empty.
  const [settledPages, setSettledPages] = useState<ReadonlySet<string>>(new Set());
  const isLoaded = settledPages.has(pathname ?? '');
  const loadedSlicesRef = useRef<Set<string>>(new Set());

  const setFeedbackNotice = useCallback((message: string | null, isError = false) => {
    setFeedbackNoticeState(message);
    setFeedbackIsError(Boolean(message) && isError);
  }, []);

  const refresh = useCallback(
    async (force = false, _quiet = false, prefetchPath: string | null = null) => {
      if (!enabled) return;
      if (force) {
        loadedSlicesRef.current.clear();
        expireClientCache('/api/v1/board/');
        expireClientCache('/api/v1/reports/executive-overview');
      }
      const needed = getBoardSlices(prefetchPath ?? pathname).filter(
        (slice) => force || !loadedSlicesRef.current.has(slice),
      );
      if (needed.length === 0) {
        if (!prefetchPath) setSettledPages((prev) => (prev.has(pathname ?? '') ? prev : new Set(prev).add(pathname ?? '')));
        return;
      }

      const failures: string[] = [];
      const jobs: Array<Promise<void>> = [];
      for (const slice of needed) {
        if (slice === 'overview') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/reports/executive-overview', { force }).then(
              ({ ok, data, error }) => {
                if (!ok || !data) {
                  failures.push(error || 'Institutional overview could not be loaded.');
                  return;
                }
                loadedSlicesRef.current.add('overview');
                const metrics = data.metrics || data;
                const finance = metrics?.finance;
                const attendance = metrics?.attendance;
                const yearName = metrics?.academicYear?.name || metrics?.academicYear?.code || '';
                const sections: any[] = (Array.isArray(metrics?.sections) ? metrics.sections : []).filter(
                  (s: any) => s.isActive !== false && s.academicYearId === metrics?.academicYear?.id,
                );
                const sum = (key: string) => sections.reduce((t, s) => t + (Number(s[key]) || 0), 0);
                setState((prev) => ({
                  ...prev,
                  enrollment: metrics?.students
                    ? {
                        total: Number(metrics.students.totalEnrolled ?? 0),
                        byGrade: Array.isArray(metrics.students.gradeDistribution) ? metrics.students.gradeDistribution : [],
                        seatsTaken: sum('occupied'),
                        seats: sum('capacity'),
                      }
                    : null,
                  fiduciary: finance
                    ? [
                        {
                          label: yearName || 'Current academic year',
                          totalInvoicedEtb: Number(finance.totalInvoicedEtb ?? 0),
                          totalCollectedEtb: Number(finance.totalCollectedEtb ?? 0),
                          totalOutstandingEtb: Number(finance.totalOutstandingEtb ?? 0),
                          collectionRatePercent: Number(finance.collectionRatePercent ?? 0),
                        },
                      ]
                    : [],
                  benchmarks:
                    attendance && Number(attendance.totalRecordsEvaluated ?? 0) > 0
                      ? [
                          {
                            metricId: 'live-attendance',
                            title: 'Average Attendance Rate',
                            category: 'RETENTION',
                            currentValue: `${Number(attendance.averageAttendanceRatePercent ?? 0)}%`,
                            notes: `Computed from ${Number(attendance.totalRecordsEvaluated).toLocaleString()} attendance records${
                              yearName ? ` for ${yearName}` : ''
                            }.`,
                          },
                        ]
                      : [],
                }));
              },
            ),
          );
        } else if (slice === 'decisions') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/board/resolutions?targetEntityType=all&targetEntityId=all', {
              force,
            }).then(({ ok, data, error }) => {
              if (!ok || !data) {
                failures.push(error || 'Governance decisions could not be loaded.');
                return;
              }
              loadedSlicesRef.current.add('decisions');
              setState((prev) => ({
                ...prev,
                resolutions: asList(data).map((d: any) => ({
                  id: String(d.id),
                  decisionNumber: String(d.decisionNumber ?? ''),
                  decisionType: String(d.decisionType ?? ''),
                  category: categoryFor(String(d.decisionType ?? '')),
                  targetEntityType: String(d.targetEntityType ?? ''),
                  targetEntityId: String(d.targetEntityId ?? ''),
                  summary: String(d.summary ?? ''),
                  decidedAt: day(d.decidedAt),
                  meetingCode: String(d.meeting?.meetingCode ?? ''),
                })),
              }));
            }),
          );
        } else if (slice === 'cases') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/board/expulsions', { force }).then(({ ok, data, error }) => {
              if (!ok || !data) {
                failures.push(error || 'Disciplinary cases could not be loaded.');
                return;
              }
              loadedSlicesRef.current.add('cases');
              setState((prev) => ({
                ...prev,
                cases: asList(data).map((c: any) => {
                  const person = c.student?.person;
                  const name = [person?.firstName, person?.middleName, person?.lastName]
                    .filter(Boolean)
                    .join(' ');
                  return {
                    caseId: String(c.id),
                    studentId: String(c.student?.studentCode || c.studentId || ''),
                    studentName: name || '—',
                    severity: String(c.severity ?? ''),
                    caseStatus: String(c.status ?? ''),
                    incidentSummary: String(c.summary ?? ''),
                    recordedAt: day(c.createdAt),
                  };
                }),
              }));
            }),
          );
        }
      }

      try {
        await Promise.all(jobs);
      } finally {
        if (!prefetchPath) setLoadError(failures.length ? failures.join(' ') : null);
        // These pages show no message of their own, so a zero there could be taken for a real figure.
        if (!prefetchPath) {
          const quiet = pathname === '/board' || pathname === '/board/academics';
          announceDataLoad({ source: 'board', failedSections: quiet ? failures.map((f) => f.replace(/\.$/, '')) : [] });
        }
        if (!prefetchPath) setSettledPages((prev) => (prev.has(pathname ?? '') ? prev : new Set(prev).add(pathname ?? '')));
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('board', () => void refresh(true));
  }, [refresh, enabled]);

  // Board-level escalations are Major / Severe cases; a case counts as decided once a
  // governance decision of type Expulsion targeting it has been recorded on the server.
  const expulsions = useMemo<ExpulsionEscalationCase[]>(() => {
    const decisionsByCase = new Map<string, BoardResolutionItem>();
    for (const r of state.resolutions) {
      if (r.decisionType === 'Expulsion' && r.targetEntityType === 'DisciplinaryCase') {
        if (!decisionsByCase.has(r.targetEntityId)) decisionsByCase.set(r.targetEntityId, r);
      }
    }
    return state.cases
      .filter((c) => c.severity === 'Severe' || c.severity === 'Major')
      .map((c) => {
        const decision = decisionsByCase.get(c.caseId);
        return {
          ...c,
          boardDecision: decision ? 'DECISION_RECORDED' : 'PENDING_RATIFICATION',
          decisionNumber: decision?.decisionNumber,
          decisionSummary: decision?.summary,
          ratificationDate: decision?.decidedAt,
        };
      });
  }, [state.cases, state.resolutions]);

  /**
   * Records a governance decision (POST /governance/decisions). The decision number is
   * supplied by the board secretary; the server enforces uniqueness and a 10+ char summary.
   */
  const recordDecision = useCallback(
    async (input: {
      decisionNumber: string;
      decisionType: GovernanceDecisionType;
      summary: string;
      targetEntityType?: string;
      targetEntityId?: string;
    }): Promise<BoardActionResult> => {
      let targetEntityType = input.targetEntityType;
      let targetEntityId = input.targetEntityId;
      if (!targetEntityType || !targetEntityId) {
        // Board-wide resolutions are recorded against the Board scope, keyed to the recording member.
        const me = await fetchAuthMe();
        const userId = me.ok ? me.data?.user?.id : null;
        if (!userId) return { ok: false, error: 'Your session could not be verified. Sign in again and retry.' };
        targetEntityType = 'Board';
        targetEntityId = String(userId);
      }
      try {
        const res = await fetch('/api/v1/board/resolutions', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            decisionNumber: input.decisionNumber.trim(),
            decisionType: input.decisionType,
            summary: input.summary.trim(),
            targetEntityType,
            targetEntityId,
          }),
        });
        if (!res.ok) {
          return { ok: false, error: await extractApiError(res, `Decision could not be recorded (HTTP ${res.status}).`) };
        }
        void refresh(true, true); // confirmed by the server: reload in the background
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach the governance service.' };
      }
    },
    [refresh],
  );

  /**
   * Records the board's determination on an escalated disciplinary case as a governance
   * decision of type Expulsion. The case status itself is advanced by the Director's office.
   */
  const ratifyExpulsionCase = useCallback(
    async (caseId: string, outcome: ExpulsionOutcome, decisionNumber: string, notes: string) => {
      const summary = `${EXPULSION_OUTCOME_LABELS[outcome]}. ${notes.trim()}`.trim();
      const result = await recordDecision({
        decisionNumber,
        decisionType: 'Expulsion',
        summary,
        targetEntityType: 'DisciplinaryCase',
        targetEntityId: caseId,
      });
      if (result.ok) {
        setFeedbackNotice(`Decision ${decisionNumber.trim()} recorded for case ${caseId.slice(0, 8)}.`);
      }
      return result;
    },
    [recordDecision, setFeedbackNotice],
  );

  const exportBoardPack = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/board/packs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          quarterLabel: `Board Executive Pack (${new Date().toISOString().slice(0, 10)})`,
        }),
      });
      if (!res.ok) {
        setFeedbackNotice(await extractApiError(res, `Board pack could not be generated (HTTP ${res.status}).`), true);
        return;
      }
      const data = await res.json().catch(() => null);
      const id = data?.id || data?.snapshotId || data?.data?.id;
      setFeedbackNotice(id ? `Board pack snapshot recorded (ID: ${id}).` : 'Board pack snapshot recorded.');
    } catch {
      setFeedbackNotice('Unable to reach the board pack service.', true);
    }
  }, [setFeedbackNotice]);

  return {
    fiduciary: state.fiduciary,
    benchmarks: state.benchmarks,
    resolutions: state.resolutions,
    expulsions,
    projects: state.projects,
    accreditation: state.accreditation,
    enrollment: state.enrollment,
    feedbackNotice,
    feedbackIsError,
    loadError,
    isLoaded,
    refresh,
    setFeedbackNotice,
    recordDecision,
    ratifyExpulsionCase,
    exportBoardPack,
  };
}

const sharedBoardStore = createSharedRoleStore(useBoardStoreState, (store) => void store.refresh(true, true), {
  domains: ['director', 'hr', 'results', 'finance', 'notifications'],
  refresh: (store) => void store.refresh(true, true),
}, '/board');

export const BoardStoreProvider = sharedBoardStore.Provider;
export const useBoardStore = sharedBoardStore.useStore;
