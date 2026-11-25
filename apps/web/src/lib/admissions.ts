'use client';

import { useState, useEffect, useCallback } from 'react';

export interface AdmissionCampaign {
  id: string;
  name: string;
  status: 'Active' | 'Closed' | 'Draft';
  opensAt: string;
  closesAt: string;
  academicYear?: string;
}

export async function getActiveCampaignStatus(): Promise<{
  isOpen: boolean;
  campaign: AdmissionCampaign | null;
  message: string;
}> {
  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
    const res = await fetch(`${apiUrl}/admissions/status`, { cache: 'no-store' });
    if (res.ok) {
      return await res.json();
    }
  } catch {}

  return {
    isOpen: false,
    campaign: null,
    message: 'Unable to determine admission campaign status from server.',
  };
}

export async function toggleCampaignState(
  campaignId: string,
  action: 'activate' | 'close',
): Promise<{ success: boolean; message?: string }> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
  const endpoint =
    action === 'activate'
      ? `${apiUrl}/admissions/campaigns/${encodeURIComponent(campaignId)}/activate`
      : `${apiUrl}/admissions/campaigns/${encodeURIComponent(campaignId)}/close`;

  const res = await fetch(endpoint, { method: 'POST', credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  return {
    success: res.ok && Boolean(data.success),
    message: data.message || data.error,
  };
}

export function useAdmissionStatus() {
  const [isOpen, setIsOpen] = useState(false);
  const [campaign, setCampaign] = useState<AdmissionCampaign | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const status = await getActiveCampaignStatus();
      setIsOpen(Boolean(status.isOpen));
      setCampaign(status.campaign ?? null);
      setMessage(status.message || '');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const setAdmissionStatus = useCallback(
    async (nextOpen: boolean) => {
      if (!campaign?.id) {
        await refresh();
        return { success: false, message: 'No active admission campaign found in database.' };
      }
      const res = await toggleCampaignState(campaign.id, nextOpen ? 'activate' : 'close');
      if (res.success) {
        setIsOpen(nextOpen);
        await refresh();
      }
      return res;
    },
    [campaign?.id, refresh],
  );

  return {
    isOpen,
    campaign,
    isLoading,
    message,
    refresh,
    setAdmissionStatus,
  };
}
