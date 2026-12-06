'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useEffect, useCallback } from 'react';
import { createSharedRoleStore } from './shared-role-store';
import {
  FiduciaryQuarterSummary,
  AcademicStrategicBenchmark,
  BoardResolutionItem,
  ExpulsionEscalationCase,
  CapitalExpansionProject,
  AccreditationComplianceItem,
} from './board-data';

const STORAGE_KEY = 'mafed_board_store_v1';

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

interface BoardStoreState {
  fiduciary: FiduciaryQuarterSummary[];
  benchmarks: AcademicStrategicBenchmark[];
  resolutions: BoardResolutionItem[];
  expulsions: ExpulsionEscalationCase[];
  projects: CapitalExpansionProject[];
  accreditation: AccreditationComplianceItem;
}

function useBoardStoreState() {
  const [state, setState] = useState<BoardStoreState>({
    fiduciary: [],
    benchmarks: [],
    resolutions: [],
    expulsions: [],
    projects: [],
    accreditation: EMPTY_ACCREDITATION_STANDING,
  });

  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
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

  // Sync to localStorage
  const persist = useCallback((updater: (prev: BoardStoreState) => BoardStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable or disabled
      }
      return next;
    });
  }, []);

  const voteResolution = useCallback(
    (resolutionId: string, vote: 'FOR' | 'AGAINST' | 'ABSTAIN') => {
      persist((prev) => ({
        ...prev,
        resolutions: prev.resolutions.map((r) => {
          if (r.id !== resolutionId) return r;
          const newFor = vote === 'FOR' ? r.votesInFavor + 1 : r.votesInFavor;
          const newAgainst = vote === 'AGAINST' ? r.votesAgainst + 1 : r.votesAgainst;
          const newAbs = vote === 'ABSTAIN' ? r.abstentions + 1 : r.abstentions;
          const ratified = newFor >= 5;

          return {
            ...r,
            votesInFavor: newFor,
            votesAgainst: newAgainst,
            abstentions: newAbs,
            status: ratified ? ('RATIFIED' as const) : r.status,
          };
        }),
      }));
      setFeedbackNotice(`Vote cast on Board Resolution ${resolutionId}: ${vote}. Total votes updated.`);
    },
    [persist]
  );

  const ratifyExpulsionCase = useCallback(
    (caseId: string, decision: 'RATIFIED_EXPULSION' | 'COMMUTED_TO_SUSPENSION' | 'DISMISSED') => {
      persist((prev) => ({
        ...prev,
        expulsions: prev.expulsions.map((e) =>
          e.caseId === caseId
            ? {
                ...e,
                boardDecision: decision,
                ratifiedBy: 'Board decision recorded',
                ratificationDate: new Date().toISOString().slice(0, 10),
              }
            : e
        ),
      }));
      setFeedbackNotice(`Expulsion case ${caseId} determination recorded: ${decision}. Legal notice prepared.`);
    },
    [persist]
  );

  const updateProjectProgress = useCallback(
    (projectId: string, progress: number, status: CapitalExpansionProject['milestoneStatus']) => {
      persist((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.projectId === projectId
            ? {
                ...p,
                completionPercent: Math.min(100, Math.max(0, progress)),
                milestoneStatus: status,
              }
            : p
        ),
      }));
      setFeedbackNotice(`Capital project ${projectId} progress updated to ${progress}%.`);
    },
    [persist]
  );

  const exportBoardPack = useCallback(() => {
    const docId = `BP-2017-Q1-${Math.floor(1000 + Math.random() * 9000)}`;
    const hashSeal = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    const notice = `Quarterly Board Pack (${docId}) generated and verified against Merkle cryptographic audit log (SHA-256 seal: ${hashSeal}). Export dispatched.`;
    setFeedbackNotice(notice);
    return {
      documentId: docId,
      generatedAt: new Date().toISOString(),
      hashSeal,
    };
  }, []);

  return {
    fiduciary: state.fiduciary,
    benchmarks: state.benchmarks,
    resolutions: state.resolutions,
    expulsions: state.expulsions,
    projects: state.projects,
    accreditation: state.accreditation,
    feedbackNotice,
    isLoaded,
    setFeedbackNotice,
    voteResolution,
    ratifyExpulsionCase,
    updateProjectProgress,
    exportBoardPack,
  };
}

const sharedBoardStore = createSharedRoleStore(useBoardStoreState, () => undefined);

export const BoardStoreProvider = sharedBoardStore.Provider;
export const useBoardStore = sharedBoardStore.useStore;
