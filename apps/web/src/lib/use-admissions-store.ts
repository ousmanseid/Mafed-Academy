'use client';

// Admissions workspace actions. Applicants, documents, campaigns, transfers and assessment results
// are never cached in the browser: each admissions page loads them from /api/v1/admissions/* and
// reloads after these actions succeed. Every action throws the server's error message on failure.

import { useState, useCallback } from 'react';
import { createSharedRoleStore } from './shared-role-store';
import { AdmissionsOfficerProfile, ApplicantDossierItem } from './admissions-data';
import { extractApiError } from './api-error';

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

async function postJson(url: string, payload: unknown, fallback: string) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await extractApiError(response, fallback));
  return response.json().catch(() => null);
}

function useAdmissionsStoreState() {
  const [profile, setProfileState] = useState<AdmissionsOfficerProfile>(EMPTY_ADMISSIONS_OFFICER_PROFILE);

  // UC-06 & BR-008: Document Verification
  const verifyDocument = useCallback(
    async (docId: string, decision: 'Verified' | 'Rejected', reason?: string) => {
      await postJson(
        '/api/v1/admissions/documents/verify',
        { documentId: docId, decision, notes: reason },
        'Failed to persist document verification.',
      );
    },
    [],
  );

  // REQ-ADM-04: Record the entrance assessment score (0-100) for an application (UUID).
  const recordExamScore = useCallback(async (applicationId: string, score: number, notes?: string) => {
    return postJson(
      '/api/v1/admissions/examinations',
      { applicationId, score, notes: notes?.trim() || undefined },
      'Failed to persist entrance assessment.',
    );
  }, []);

  // UC-08 & UAT-01: Decide Admission Outcome
  const decideAdmissionOutcome = useCallback(
    async (applicantId: string, outcome: 'Accepted' | 'WaitingList' | 'Rejected', reason?: string) => {
      await postJson(
        '/api/v1/admissions/decisions',
        { applicationId: applicantId, outcome, reason },
        'Failed to persist admission decision.',
      );
    },
    [],
  );

  // C-23 & REQ-ADM-01: Toggle Campaign Status
  const updateCampaignStatus = useCallback(async (campaignId: string, status: 'Active' | 'Closed') => {
    await postJson(
      '/api/v1/admissions/campaigns/toggle',
      { campaignId, open: status === 'Active' },
      'Failed to update admission campaign.',
    );
  }, []);

  // Register New Applicant via Backend API
  const registerNewApplicant = useCallback(
    async (
      newApp: Omit<ApplicantDossierItem, 'id' | 'applicationNumber' | 'submittedAt' | 'status' | 'documentsVerified' | 'appFeeVerified'>,
    ) => {
      const json = await postJson(
        '/api/v1/admissions/applications',
        newApp,
        'Failed to submit application to backend database.',
      );
      if (!json?.data) throw new Error('The server did not return the created application.');
      return json.data as ApplicantDossierItem;
    },
    [],
  );

  // Update Profile
  const updateProfile = useCallback(async (phone: string, officeLocation: string) => {
    const response = await fetch('/api/v1/hr/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ phone, officeLocation }),
    });
    if (!response.ok) throw new Error(await extractApiError(response, 'Failed to update staff profile.'));
    setProfileState((prev) => ({ ...prev, phone, officeLocation }));
  }, []);

  return {
    profile,
    verifyDocument,
    recordExamScore,
    decideAdmissionOutcome,
    updateCampaignStatus,
    registerNewApplicant,
    updateProfile,
  };
}

const sharedAdmissionsStore = createSharedRoleStore(useAdmissionsStoreState, () => undefined);

export const AdmissionsStoreProvider = sharedAdmissionsStore.Provider;
export const useAdmissionsStore = sharedAdmissionsStore.useStore;
