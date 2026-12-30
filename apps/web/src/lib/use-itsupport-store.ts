'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { extractApiError } from './api-error';
import { announceDataLoad, onDataRetry } from './section-loader';
import { expireClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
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

function getItSupportSlices(pathname: string | null): string[] {
  if (!pathname) {
    return ['overview', 'tickets', 'workstations', 'network', 'hardware', 'software', 'telemetry', 'profile'];
  }
  if (pathname.startsWith('/it-support/tickets')) return ['tickets'];
  if (pathname.startsWith('/it-support/workstations')) return ['workstations'];
  if (pathname.startsWith('/it-support/network')) return ['network'];
  if (pathname.startsWith('/it-support/hardware')) return ['hardware'];
  if (pathname.startsWith('/it-support/software')) return ['software'];
  if (pathname.startsWith('/it-support/telemetry')) return ['telemetry'];
  if (pathname.startsWith('/it-support/profile')) return ['profile'];
  if (pathname.startsWith('/it-support/passwords')) return [];
  return ['overview', 'tickets'];
}

function useItSupportStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedSlicesRef = useRef<Set<string>>(new Set());
  /** Slices whose data has been shown before (kept across refreshes; see `blocking` in refresh). */
  const seenSlicesRef = useRef<Set<string>>(new Set());
  const blockingLoadsRef = useRef(0);
  const [overview, setOverview] = useState<ItSupportOverviewData | null>(null);
  const [tickets, setTickets] = useState<ItTicketItem[]>([]);
  const [workstations, setWorkstations] = useState<ItWorkstationItem[]>([]);
  const [networkAps, setNetworkAps] = useState<ItNetworkApItem[]>([]);
  const [hardware, setHardware] = useState<ItHardwareItem[]>([]);
  const [software, setSoftware] = useState<ItSoftwareLicenseItem[]>([]);
  const [accounts, setAccounts] = useState<ItRecoverableAccountItem[]>([]);
  const [accountsTotal, setAccountsTotal] = useState<number | null>(null);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const accountsRequest = useRef(0);
  /** Server-searched, bounded account list (exact total in x-total-count). */
  const loadAccounts = useCallback(async (search = '', status = '', limit = 200) => {
    const id = ++accountsRequest.current;
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const p = new URLSearchParams({ limit: String(limit) });
      if (search.trim()) p.set('search', search.trim());
      if (status) p.set('status', status);
      const res = await fetch(`/api/v1/itsupport/passwords?${p.toString()}`, { credentials: 'include' });
      if (id !== accountsRequest.current) return; // a newer search superseded this one
      if (!res.ok) {
        setAccountsError(await extractApiError(res, 'Unable to load accounts.'));
        return;
      }
      const d = await res.json();
      if (id !== accountsRequest.current) return;
      if (Array.isArray(d)) setAccounts(d);
      const total = Number(res.headers.get('x-total-count'));
      setAccountsTotal(Number.isFinite(total) && res.headers.has('x-total-count') ? total : Array.isArray(d) ? d.length : null);
    } catch (err) {
      if (id === accountsRequest.current) setAccountsError(err instanceof Error ? err.message : 'Unable to load accounts.');
    } finally {
      if (id === accountsRequest.current) setAccountsLoading(false);
    }
  }, []);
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

  const refresh = useCallback(
    async (force = false, quiet = false, prefetchPath: string | null = null) => {
      if (!enabled) return;
      if (force) {
        for (const slice of loadedSlicesRef.current) seenSlicesRef.current.add(slice);
        loadedSlicesRef.current.clear();
        expireClientCache('/api/v1/itsupport/');
      }
      const needed = getItSupportSlices(prefetchPath ?? pathname).filter(
        (slice) => force || !loadedSlicesRef.current.has(slice),
      );
      if (needed.length === 0) {
        if (!prefetchPath) setLoading(false);
        return;
      }

      // The loading state is only for data that has never been on screen. A slice shown before keeps its
      // rows while it reloads (after a save, on retry, on a live event).
      const blocking = !quiet && needed.some((slice) => !seenSlicesRef.current.has(slice));
      if (blocking) {
        blockingLoadsRef.current += 1;
        setLoading(true);
      }
      const showError = prefetchPath ? () => undefined : setError;
      showError(null);
      const failedSections: string[] = [];
      try {
        const jobs: Array<Promise<void>> = [];
        for (const slice of needed) {
          if (slice === 'overview') {
            jobs.push(
              cachedSectionJson<ItSupportOverviewData>('/api/v1/itsupport/overview', { force }).then(
                ({ ok, data, error: errMsg }) => {
                  if (!ok || !data) {
                    failedSections.push('Overview');
                    showError(errMsg || 'Unable to load IT Support operations workspace.');
                  } else {
                    setOverview(data);
                    loadedSlicesRef.current.add('overview');
                  }
                },
              ),
            );
          } else if (slice === 'tickets') {
            jobs.push(
              cachedSectionJson<ItTicketItem[]>('/api/v1/itsupport/tickets', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Tickets');
                  else {
                    if (Array.isArray(data)) setTickets(data);
                    loadedSlicesRef.current.add('tickets');
                  }
                },
              ),
            );
          } else if (slice === 'workstations') {
            jobs.push(
              cachedSectionJson<ItWorkstationItem[]>('/api/v1/itsupport/workstations', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Workstations');
                  else {
                    if (Array.isArray(data)) setWorkstations(data);
                    loadedSlicesRef.current.add('workstations');
                  }
                },
              ),
            );
          } else if (slice === 'network') {
            jobs.push(
              cachedSectionJson<ItNetworkApItem[]>('/api/v1/itsupport/network', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Network');
                  else {
                    if (Array.isArray(data)) setNetworkAps(data);
                    loadedSlicesRef.current.add('network');
                  }
                },
              ),
            );
          } else if (slice === 'hardware') {
            jobs.push(
              cachedSectionJson<ItHardwareItem[]>('/api/v1/itsupport/hardware', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Hardware');
                  else {
                    if (Array.isArray(data)) setHardware(data);
                    loadedSlicesRef.current.add('hardware');
                  }
                },
              ),
            );
          } else if (slice === 'software') {
            jobs.push(
              cachedSectionJson<ItSoftwareLicenseItem[]>('/api/v1/itsupport/software', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Software');
                  else {
                    if (Array.isArray(data)) setSoftware(data);
                    loadedSlicesRef.current.add('software');
                  }
                },
              ),
            );
          } else if (slice === 'telemetry') {
            jobs.push(
              cachedSectionJson<ItTelemetryData>('/api/v1/itsupport/telemetry', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Telemetry');
                  else {
                    setTelemetry(data);
                    loadedSlicesRef.current.add('telemetry');
                  }
                },
              ),
            );
          } else if (slice === 'profile') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/itsupport/profile', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Profile');
                else {
                  setProfile(data);
                  loadedSlicesRef.current.add('profile');
                }
              }),
            );
          }
        }
        await Promise.all(jobs);
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Unable to synchronize IT Support workspace.');
      } finally {
        if (!prefetchPath) announceDataLoad({ source: 'itsupport', failedSections });
        if (blocking) blockingLoadsRef.current -= 1;
        if (blocking && blockingLoadsRef.current === 0) setLoading(false);
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('itsupport', () => void refresh(true));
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
      void refresh(true, true); // confirmed by the server: reload in the background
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
    accountsTotal,
    accountsLoading,
    accountsError,
    loadAccounts,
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
const sharedItSupportStore = createSharedRoleStore(useItSupportStoreState, (store) => void store.refresh(true, true), {
  domains: ['admin', 'notifications'],
  refresh: (store) => void store.refresh(true, true),
}, '/it-support');
export const ItSupportStoreProvider = sharedItSupportStore.Provider;
export const useItSupportStore = sharedItSupportStore.useStore;
