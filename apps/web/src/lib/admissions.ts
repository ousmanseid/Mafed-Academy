'use client';

import { useState, useEffect, useCallback } from 'react';
import { cachedJsonFetch, invalidateClientCache } from './client-cache';

export interface AdmissionCampaign {
  id: string;
  name: string;
  status: 'Active' | 'Closed' | 'Draft';
  opensAt: string;
  closesAt: string;
  academicYear?: string;
}

export async function getActiveCampaignStatus(force = false): Promise<{
  isOpen: boolean;
  campaign: AdmissionCampaign | null;
  latestCampaign?: AdmissionCampaign | null;
  message: string;
}> {
  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
    const res = await cachedJsonFetch<any>(`${apiUrl}/admissions/status`, {
      ttlMs: 30_000,
      force,
    });
    if (res.ok && res.data) {
      return res.data;
    }
  } catch {}

  return {
    isOpen: false,
    campaign: null,
    latestCampaign: null,
    message: 'Unable to determine admission campaign status from server.',
  };
}

export async function toggleCampaignState(
  campaignId: string,
  action: 'activate' | 'close',
): Promise<{ success: boolean; isOpen?: boolean; message?: string }> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
  const endpoint =
    action === 'activate'
      ? `${apiUrl}/admissions/campaigns/${encodeURIComponent(campaignId)}/activate`
      : `${apiUrl}/admissions/campaigns/${encodeURIComponent(campaignId)}/close`;

  const res = await fetch(endpoint, { method: 'POST', credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  const ok = res.ok && data?.success !== false;
  if (ok) {
    invalidateClientCache('/api/v1/admissions/');
  }
  return {
    success: ok,
    isOpen: typeof data?.isOpen === 'boolean' ? data.isOpen : action === 'activate',
    message: data?.message || data?.error?.message || data?.error,
  };
}

export function useAdmissionStatus() {
  const [isOpen, setIsOpen] = useState(false);
  const [campaign, setCampaign] = useState<AdmissionCampaign | null>(null);
  const [latestCampaign, setLatestCampaign] = useState<AdmissionCampaign | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState('');

  const refresh = useCallback(async (forceArg?: any) => {
    const force = forceArg === true || (typeof forceArg === 'object' && forceArg !== null);
    setIsLoading(true);
    try {
      const status = await getActiveCampaignStatus(force);
      setIsOpen(Boolean(status.isOpen));
      setCampaign(status.campaign ?? null);
      setLatestCampaign(status.latestCampaign ?? status.campaign ?? null);
      setMessage(status.message || '');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setAdmissionStatus = useCallback(
    async (
      nextOpen: boolean,
      targetCampaignId?: string,
    ): Promise<{ success: boolean; isOpen?: boolean; message?: string }> => {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
      const campaignId = targetCampaignId || campaign?.id || latestCampaign?.id;
      const res = await fetch(`${apiUrl}/admissions/campaigns/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          open: nextOpen,
          ...(campaignId ? { campaignId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      const ok = res.ok && data?.success !== false;
      if (ok) {
        invalidateClientCache('/api/v1/admissions/');
        setIsOpen(Boolean(data.isOpen));
        await refresh(true);
        return {
          success: true,
          isOpen: Boolean(data.isOpen),
          message:
            data.message ||
            (data.isOpen
              ? 'Admissions campaign is now OPEN.'
              : 'Admissions campaign is now CLOSED.'),
        };
      }
      return {
        success: false,
        message: data?.error?.message || data?.error || data?.message || 'Unable to update campaign status.',
      };
    },
    [campaign?.id, latestCampaign?.id, refresh],
  );

  return {
    isOpen,
    campaign,
    latestCampaign,
    isLoading,
    message,
    refresh,
    setAdmissionStatus,
  };
}
