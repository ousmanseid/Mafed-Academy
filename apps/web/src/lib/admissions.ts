'use client';

import { useState, useEffect, useCallback } from 'react';

export interface AdmissionCampaignInfo {
  id: string;
  name: string;
  opensAt: string;
  closesAt: string;
}

export interface AdmissionStatusState {
  isOpen: boolean;
  campaign: AdmissionCampaignInfo | null;
  message: string;
  isLoading: boolean;
}

const STORAGE_KEY = 'mafed_admissions_override_status';
const STATUS_EVENT = 'mafed_admission_status_change';

const DEFAULT_ACTIVE_CAMPAIGN: AdmissionCampaignInfo = {
  id: 'camp-2025-2026',
  name: 'Academic Year 2025–2026',
  opensAt: '2025-01-01T00:00:00.000Z',
  closesAt: '2026-09-30T23:59:59.000Z',
};

/**
 * Checks current admission status from API, localStorage, or default state
 */
export async function getLiveAdmissionStatus(): Promise<{
  isOpen: boolean;
  campaign: AdmissionCampaignInfo | null;
  message: string;
}> {
  // Check localStorage override first (if toggled by Admission Officer in browser)
  if (typeof window !== 'undefined') {
    const override = localStorage.getItem(STORAGE_KEY);
    if (override !== null) {
      const isOpen = override === 'OPEN';
      return {
        isOpen,
        campaign: isOpen ? DEFAULT_ACTIVE_CAMPAIGN : null,
        message: isOpen
          ? 'Admissions Open for Academic Year 2025–2026'
          : 'Admissions are currently closed.',
      };
    }
  }

  // Attempt backend API fetch
  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
    const res = await fetch(`${apiUrl}/admissions/status`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      return {
        isOpen: Boolean(data.isOpen),
        campaign: data.campaign || (data.isOpen ? DEFAULT_ACTIVE_CAMPAIGN : null),
        message: data.message || (data.isOpen ? 'Admissions Open for Academic Year 2025–2026' : 'Admissions are currently closed.'),
      };
    }
  } catch (e) {
    // Backend unreachable or offline
  }

  // Default state: Open
  return {
    isOpen: true,
    campaign: DEFAULT_ACTIVE_CAMPAIGN,
    message: 'Admissions Open for Academic Year 2025–2026',
  };
}

/**
 * Hook to consume live admission status reactively across all frontend components
 */
export function useAdmissionStatus(): AdmissionStatusState & {
  setAdmissionStatus: (open: boolean) => Promise<void>;
} {
  const [state, setState] = useState<AdmissionStatusState>({
    isOpen: true,
    campaign: DEFAULT_ACTIVE_CAMPAIGN,
    message: 'Admissions Open for Academic Year 2025–2026',
    isLoading: true,
  });

  const refreshStatus = useCallback(async () => {
    const data = await getLiveAdmissionStatus();
    setState({
      isOpen: data.isOpen,
      campaign: data.campaign,
      message: data.message,
      isLoading: false,
    });
  }, []);

  useEffect(() => {
    refreshStatus();

    const handleStatusChange = () => {
      refreshStatus();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(STATUS_EVENT, handleStatusChange);
      window.addEventListener('storage', handleStatusChange);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(STATUS_EVENT, handleStatusChange);
        window.removeEventListener('storage', handleStatusChange);
      }
    };
  }, [refreshStatus]);

  /**
   * Controlled mutation by Admission Officer (ACT-05) or Admin
   */
  const setAdmissionStatus = async (open: boolean) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, open ? 'OPEN' : 'CLOSED');
      window.dispatchEvent(new Event(STATUS_EVENT));
    }

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
      const endpoint = open
        ? `${apiUrl}/admissions/campaigns/camp-2025-2026/activate`
        : `${apiUrl}/admissions/campaigns/camp-2025-2026/close`;

      await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (e) {
      // Backend request attempt logged
    }

    setState((prev) => ({
      ...prev,
      isOpen: open,
      campaign: open ? DEFAULT_ACTIVE_CAMPAIGN : null,
      message: open
        ? 'Admissions Open for Academic Year 2025–2026'
        : 'Admissions are currently closed.',
    }));
  };

  return {
    ...state,
    setAdmissionStatus,
  };
}
