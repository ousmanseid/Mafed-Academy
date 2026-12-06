'use client';

import { useState, useEffect, useCallback } from 'react';
import { extractApiError } from './api-error';
import { createSectionLoader, onDataRetry } from './section-loader';
import { createSharedRoleStore } from './shared-role-store';

export interface ItSupportOverviewData {
  metrics: {
    openTicketsCount: number;
    escalatedTicketsCount: number;
    totalTicketsCount: number;
    onlineWorkstationsCount: number;
    totalWorkstationsCount: number;
    operationalApsCount: number;
    totalApsCount: number;
    hardwareAssetsCount: number;
    softwareLicensesCount: number;
    activeSessionsCount: number;
    lockedAccountsCount: number;
    dbStatus: string;
  };
  recentTickets: any[];
  readiness: any;
}

export interface ItTicketItem {
  id: string;
  ticketCode: string;
  category: string;
  status: string;
  summary: string;
  requesterName: string;
  assigneeName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItWorkstationItem {
  id: string;
  assetTag: string;
  hostname: string;
  labOrLocation: string;
  osVersion: string;
  ipAddress?: string | null;
  status: string;
  lastSeenAt: string;
}

export interface ItNetworkApItem {
  id: string;
  apCode: string;
  ssid: string;
  location: string;
  vlanTag?: string | null;
  ipAddress?: string | null;
  status: string;
  connectedClientsCount: number;
  latencyMs?: number | null;
}

export interface ItHardwareItem {
  id: string;
  serialNumber: string;
  assetType: string;
  modelName: string;
  assignedLocationOrUser?: string | null;
  warrantyUntil?: string | null;
  status: string;
}

export interface ItSoftwareLicenseItem {
  id: string;
  productName: string;
  vendor: string;
  licenseType: string;
  seatsTotal: number;
  seatsAssigned: number;
  expiresAt?: string | null;
  status: string;
}

export interface ItRecoverableAccountItem {
  id: string;
  username: string;
  fullName: string;
  email: string;
  status: string;
  roleCodes: string[];
  roleName: string;
  failedLoginAttempts: number;
  mustChangePassword: boolean;
  isPrivilegedProtected: boolean;
}

export interface ItTelemetryData {
  readiness: any;
  runtime: {
    nodeVersion: string;
    uptimeSeconds: number;
    heapUsedMb: number;
    rssMb: number;
  };
  database: {
    activeSessionsCount: number;
    outboxPendingCount: number;
    outboxDeadLetterCount: number;
    totalAuditLogsCount: number;
    smtpConfigured: boolean;
  };
  collectedAt: string;
}

function useItSupportStoreState(enabled = true) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<ItSupportOverviewData | null>(null);
  const [tickets, setTickets] = useState<ItTicketItem[]>([]);
  const [workstations, setWorkstations] = useState<ItWorkstationItem[]>([]);
  const [networkAps, setNetworkAps] = useState<ItNetworkApItem[]>([]);
  const [hardware, setHardware] = useState<ItHardwareItem[]>([]);
  const [software, setSoftware] = useState<ItSoftwareLicenseItem[]>([]);
  const [accounts, setAccounts] = useState<ItRecoverableAccountItem[]>([]);
  const [telemetry, setTelemetry] = useState<ItTelemetryData | null>(null);
  const [profile, setProfile] = useState<{
    fullName: string;
    email: string;
    phone: string;
    staffId: string;
    roleTitle: string;
    department: string;
    officeLocation: string;
  } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const sections = createSectionLoader('itsupport');
    try {
      const [ovRes, tktRes, wsRes, netRes, hwRes, swRes, accRes, telRes, profRes] =
        await Promise.all([
          sections.fetch('/api/v1/itsupport/overview', 'Overview'),
          sections.fetch('/api/v1/itsupport/tickets', 'Tickets'),
          sections.fetch('/api/v1/itsupport/workstations', 'Workstations'),
          sections.fetch('/api/v1/itsupport/network', 'Network'),
          sections.fetch('/api/v1/itsupport/hardware', 'Hardware'),
          sections.fetch('/api/v1/itsupport/software', 'Software'),
          sections.fetch('/api/v1/itsupport/passwords', 'Passwords'),
          sections.fetch('/api/v1/itsupport/telemetry', 'Telemetry'),
          sections.fetch('/api/v1/itsupport/profile', 'Profile'),
        ]);

      if (!ovRes.ok) {
        setError(await extractApiError(ovRes, 'Unable to load IT Support operations workspace.'));
      } else {
        setOverview(await ovRes.json());
      }

      if (tktRes.ok) {
        const d = await tktRes.json();
        if (Array.isArray(d)) setTickets(d);
      }
      if (wsRes.ok) {
        const d = await wsRes.json();
        if (Array.isArray(d)) setWorkstations(d);
      }
      if (netRes.ok) {
        const d = await netRes.json();
        if (Array.isArray(d)) setNetworkAps(d);
      }
      if (hwRes.ok) {
        const d = await hwRes.json();
        if (Array.isArray(d)) setHardware(d);
      }
      if (swRes.ok) {
        const d = await swRes.json();
        if (Array.isArray(d)) setSoftware(d);
      }
      if (accRes.ok) {
        const d = await accRes.json();
        if (Array.isArray(d)) setAccounts(d);
      }
      if (telRes.ok) setTelemetry(await telRes.json());
      if (profRes.ok) setProfile(await profRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to synchronize IT Support workspace.');
    } finally {
      await sections.report();
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return onDataRetry('itsupport', () => void refresh());
  }, [refresh, enabled]);

  const sendJson = useCallback(
    async (url: string, body: unknown, method: 'POST' | 'PATCH' | 'PUT' = 'POST') => {
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Request failed.'));
      }
      const data = await res.json();
      await refresh();
      return data;
    },
    [refresh],
  );

  return {
    loading,
    error,
    refresh,
    overview,
    tickets,
    workstations,
    networkAps,
    hardware,
    software,
    accounts,
    telemetry,
    profile,
    createTicket: (payload: { category: string; summary: string }) =>
      sendJson('/api/v1/itsupport/tickets', payload),
    updateTicketStatus: (id: string, status: string) =>
      sendJson(`/api/v1/itsupport/tickets/${id}`, { status, assignToSelf: true }, 'PATCH'),
    registerWorkstation: (payload: {
      assetTag: string;
      hostname: string;
      labOrLocation: string;
      osVersion: string;
      ipAddress?: string;
    }) => sendJson('/api/v1/itsupport/workstations', payload),
    updateWorkstationStatus: (id: string, status: string) =>
      sendJson(`/api/v1/itsupport/workstations/${id}/status`, { status }, 'PATCH'),
    upsertNetworkAp: (payload: {
      apCode: string;
      ssid: string;
      location: string;
      vlanTag?: string;
      ipAddress?: string;
      status?: string;
      connectedClientsCount?: number;
      latencyMs?: number;
    }) => sendJson('/api/v1/itsupport/network', payload),
    registerHardware: (payload: {
      serialNumber: string;
      assetType: string;
      modelName: string;
      assignedLocationOrUser?: string;
      warrantyUntil?: string;
    }) => sendJson('/api/v1/itsupport/hardware', payload),
    registerSoftware: (payload: {
      productName: string;
      vendor: string;
      licenseType: string;
      seatsTotal: number;
      seatsAssigned?: number;
      expiresAt?: string;
    }) => sendJson('/api/v1/itsupport/software', payload),
    issueRecoveryLink: (userId: string) =>
      sendJson('/api/v1/itsupport/passwords', { userId }),
    updateProfileContact: (phone: string, officeLocation: string) =>
      sendJson('/api/v1/itsupport/profile', { phone, officeLocation }, 'PUT'),
  };
}

// One store per role section (mounted by the role's layout); see shared-role-store.tsx.
const sharedItSupportStore = createSharedRoleStore(useItSupportStoreState, (store) => void store.refresh());
export const ItSupportStoreProvider = sharedItSupportStore.Provider;
export const useItSupportStore = sharedItSupportStore.useStore;
