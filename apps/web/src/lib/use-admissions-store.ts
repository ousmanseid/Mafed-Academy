'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useCallback } from 'react';
import {
  AdmissionsOfficerProfile,
  AdmissionCampaignItem,
  ApplicantDossierItem,
  DocumentVerificationItem,
  EntranceExamScheduleItem,
  TransferClearanceItem,
  AdmissionsMetrics,
} from './admissions-data';

const STORAGE_PREFIX = 'mafed_admissions_';

const EMPTY_ADMISSIONS_OFFICER_PROFILE: AdmissionsOfficerProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  tenureStartYear: '',
  department: '',
  activeCampaignRef: '',
  authorityStatement: '',
};

const EMPTY_ADMISSIONS_METRICS: AdmissionsMetrics = {
  totalApplications: 0,
  submittedAwaitingTriage: 0,
  documentsUnderReview: 0,
  readyForDecision: 0,
  offersExtended: 0,
  offersAccepted: 0,
  waitingListCount: 0,
  rejectedCount: 0,
  seatCapacityTotal: 0,
  seatUtilizationPct: 0,
};

function getStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setStored<T>(key: string, val: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(val));
  } catch {
    // quota fallback
  }
}

export function useAdmissionsStore() {
  const [profile, setProfileState] = useState<AdmissionsOfficerProfile>(() =>
    getStored('profile', EMPTY_ADMISSIONS_OFFICER_PROFILE)
  );

  const [campaigns, setCampaignsState] = useState<AdmissionCampaignItem[]>(() =>
    getStored<AdmissionCampaignItem[]>('campaigns', [])
  );

  const [applicants, setApplicantsState] = useState<ApplicantDossierItem[]>(() =>
    getStored<ApplicantDossierItem[]>('applicants', [])
  );

  const [documents, setDocumentsState] = useState<DocumentVerificationItem[]>(() =>
    getStored<DocumentVerificationItem[]>('documents', [])
  );

  const [exams, setExamsState] = useState<EntranceExamScheduleItem[]>(() =>
    getStored<EntranceExamScheduleItem[]>('exams', [])
  );

  const [transfers, setTransfersState] = useState<TransferClearanceItem[]>(() =>
    getStored<TransferClearanceItem[]>('transfers', [])
  );

  const [metrics, setMetricsState] = useState<AdmissionsMetrics>(() =>
    getStored('metrics', EMPTY_ADMISSIONS_METRICS)
  );

  const setApplicants = useCallback(
    (updater: (prev: ApplicantDossierItem[]) => ApplicantDossierItem[]) => {
      setApplicantsState((prev) => {
        const next = updater(prev);
        setStored('applicants', next);
        return next;
      });
    },
    []
  );

  const setDocuments = useCallback(
    (updater: (prev: DocumentVerificationItem[]) => DocumentVerificationItem[]) => {
      setDocumentsState((prev) => {
        const next = updater(prev);
        setStored('documents', next);
        return next;
      });
    },
    []
  );

  const setCampaigns = useCallback(
    (updater: (prev: AdmissionCampaignItem[]) => AdmissionCampaignItem[]) => {
      setCampaignsState((prev) => {
        const next = updater(prev);
        setStored('campaigns', next);
        return next;
      });
    },
    []
  );

  const setTransfers = useCallback(
    (updater: (prev: TransferClearanceItem[]) => TransferClearanceItem[]) => {
      setTransfersState((prev) => {
        const next = updater(prev);
        setStored('transfers', next);
        return next;
      });
    },
    []
  );

  // 1. UC-06 & BR-008: Document Verification
  const verifyDocument = useCallback(
    (docId: string, decision: 'Verified' | 'Rejected', reason?: string) => {
      const today = new Date().toISOString().split('T')[0]!;

      let targetApplicantId = '';

      setDocuments((prevDocs) =>
        prevDocs.map((doc) => {
          if (doc.id === docId) {
            targetApplicantId = doc.applicantId;
            return {
              ...doc,
              status: decision,
              rejectionReason: decision === 'Rejected' ? reason : undefined,
              verifiedBy: profile.fullName,
              verifiedAt: today,
            };
          }
          return doc;
        })
      );

      if (targetApplicantId) {
        setApplicants((prevApps) =>
          prevApps.map((app) => {
            if (app.id === targetApplicantId) {
              if (decision === 'Rejected') {
                return {
                  ...app,
                  status: 'DocumentsIncomplete',
                  documentsVerified: false,
                  notes: `Document rejected: ${reason || 'Incomplete submission'}`,
                };
              } else {
                return {
                  ...app,
                  status: app.appFeeVerified ? 'ReadyForDecision' : 'UnderReview',
                  documentsVerified: true,
                };
              }
            }
            return app;
          })
        );
      }
    },
    [profile.fullName, setDocuments, setApplicants]
  );

  // 2. REQ-ADM-04: Record Exam & Interview Scores
  const recordExamScore = useCallback(
    (applicantId: string, examScore: number, interviewScore?: number) => {
      setApplicants((prev) =>
        prev.map((app) =>
          app.id === applicantId || app.applicationNumber === applicantId
            ? {
                ...app,
                entranceExamScore: examScore,
                interviewScore: interviewScore ?? app.interviewScore,
                status: app.documentsVerified ? 'ReadyForDecision' : app.status,
              }
            : app
        )
      );
    },
    [setApplicants]
  );

  // 3. UC-08 & UAT-01: Decide Admission Outcome
  const decideAdmissionOutcome = useCallback(
    (
      applicantId: string,
      outcome: 'Accepted' | 'WaitingList' | 'Rejected',
      reason?: string
    ) => {
      setApplicants((prev) =>
        prev.map((app) => {
          if (app.id === applicantId || app.applicationNumber === applicantId) {
            return {
              ...app,
              status:
                outcome === 'Accepted'
                  ? 'OfferExtended'
                  : outcome === 'WaitingList'
                  ? 'WaitingList'
                  : 'Rejected',
              decisionReason: reason || (outcome === 'Accepted' ? 'Academic eligibility and capacity confirmed.' : undefined),
            };
          }
          return app;
        })
      );
    },
    [setApplicants]
  );

  // 4. IC-10: Issue / Extend Offer
  const issueOffer = useCallback(
    (applicantId: string) => {
      setApplicants((prev) =>
        prev.map((app) =>
          app.id === applicantId || app.applicationNumber === applicantId
            ? { ...app, status: 'OfferExtended' }
            : app
        )
      );
    },
    [setApplicants]
  );

  // 5. WF-02, UC-10 & BR-010: Verify Transfer Clearance
  const verifyTransferClearance = useCallback(
    (recordId: string, status: 'Clearance Verified' | 'Disciplinary Hold') => {
      const today = new Date().toISOString().split('T')[0]!;

      setTransfers((prev) =>
        prev.map((tr) =>
          tr.id === recordId || tr.transferRecordRef === recordId
            ? {
                ...tr,
                status,
                verifiedDate: today,
                verifiedByOfficer: profile.fullName,
              }
            : tr
        )
      );
    },
    [profile.fullName, setTransfers]
  );

  // 6. C-23 & REQ-ADM-01: Toggle Campaign Status
  const updateCampaignStatus = useCallback(
    (campaignId: string, status: 'Active' | 'Closed') => {
      setCampaigns((prev) =>
        prev.map((cmp) =>
          cmp.id === campaignId || cmp.campaignCode === campaignId
            ? { ...cmp, status }
            : cmp
        )
      );
    },
    [setCampaigns]
  );

  // 7. Register New Applicant via Backend API
  const registerNewApplicant = useCallback(
    async (newApp: Omit<ApplicantDossierItem, 'id' | 'applicationNumber' | 'submittedAt' | 'status' | 'documentsVerified' | 'appFeeVerified'>) => {
      const res = await fetch('/api/v1/admissions/applications', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(newApp),
      });
      const json = await res.json();
      if (!res.ok || !json?.data) {
        throw new Error(json?.message || json?.error || 'Failed to submit application to backend database.');
      }
      const created: ApplicantDossierItem = json.data;
      setApplicants((prev) => [created, ...prev]);
      return created;
    },
    [setApplicants]
  );

  // 8. Update Profile
  const updateProfile = useCallback(
    (phone: string, officeLocation: string) => {
      setProfileState((prev) => {
        const next = { ...prev, phone, officeLocation };
        setStored('profile', next);
        return next;
      });
    },
    []
  );

  return {
    profile,
    campaigns,
    applicants,
    documents,
    exams,
    transfers,
    metrics,
    verifyDocument,
    recordExamScore,
    decideAdmissionOutcome,
    issueOffer,
    verifyTransferClearance,
    updateCampaignStatus,
    registerNewApplicant,
    updateProfile,
  };
}
