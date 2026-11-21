'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  HelpdeskTicket,
  CampusWorkstation,
  NetworkAccessPoint,
  SupervisedPasswordResetRequest,
  HardwarePeripheralItem,
  SoftwareLicenseEntry,
  WorkstationStatus,
  INITIAL_SUPPORT_TICKETS,
  INITIAL_WORKSTATIONS,
  INITIAL_ACCESS_POINTS,
  INITIAL_PASSWORD_RESETS,
  INITIAL_HARDWARE_PERIPHERALS,
  INITIAL_SOFTWARE_LICENSES,
} from './itsupport-data';

const STORAGE_KEY = 'mafed_itsupport_store_v1';

interface ItSupportStoreState {
  tickets: HelpdeskTicket[];
  workstations: CampusWorkstation[];
  accessPoints: NetworkAccessPoint[];
  passwordResets: SupervisedPasswordResetRequest[];
  peripherals: HardwarePeripheralItem[];
  licenses: SoftwareLicenseEntry[];
}

export function useItSupportStore() {
  const [state, setState] = useState<ItSupportStoreState>({
    tickets: INITIAL_SUPPORT_TICKETS,
    workstations: INITIAL_WORKSTATIONS,
    accessPoints: INITIAL_ACCESS_POINTS,
    passwordResets: INITIAL_PASSWORD_RESETS,
    peripherals: INITIAL_HARDWARE_PERIPHERALS,
    licenses: INITIAL_SOFTWARE_LICENSES,
  });

  const [ticketFilter, setTicketFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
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
      // Fallback to initial seeds
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // Sync to localStorage
  const persist = useCallback((updater: (prev: ItSupportStoreState) => ItSupportStoreState) => {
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

  const resolveTicket = useCallback(
    (ticketId: string, notes?: string) => {
      persist((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                status: 'RESOLVED',
                resolvedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                resolutionNotes: notes || t.resolutionNotes || 'Technician resolved issue on-site.',
              }
            : t
        ),
      }));
      setFeedbackMessage(`Ticket ${ticketId} resolved successfully. Closure notice dispatched to requester.`);
    },
    [persist]
  );

  const updateTicketStatus = useCallback(
    (ticketId: string, status: HelpdeskTicket['status']) => {
      persist((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => (t.id === ticketId ? { ...t, status } : t)),
      }));
      setFeedbackMessage(`Ticket ${ticketId} status updated to ${status}.`);
    },
    [persist]
  );

  const createTicket = useCallback(
    (data: Omit<HelpdeskTicket, 'id' | 'createdAt' | 'status'>) => {
      const newId = `TCK-2026-0${Math.floor(87 + Math.random() * 900)}`;
      const newTicket: HelpdeskTicket = {
        ...data,
        id: newId,
        status: 'OPEN',
        createdAt: 'Just now',
      };

      persist((prev) => ({
        ...prev,
        tickets: [newTicket, ...prev.tickets],
      }));
      setFeedbackMessage(`New support ticket ${newId} logged and placed in active triage queue.`);
      return newTicket;
    },
    [persist]
  );

  const verifyInPersonAndDispatchOtp = useCallback(
    (requestId: string) => {
      const randomOtp = `MF-${Math.floor(100000 + Math.random() * 900000)}`;
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      persist((prev) => ({
        ...prev,
        passwordResets: prev.passwordResets.map((r) =>
          r.requestId === requestId
            ? {
                ...r,
                inPersonVerified: true,
                status: 'APPROVED_OTP_DISPATCHED',
                temporaryOtp: randomOtp,
                otpExpiresAt: expiresAt,
                completedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              }
            : r
        ),
      }));
      setFeedbackMessage(`Staff identity verified in person. One-time pass ${randomOtp} generated (valid 15 mins).`);
      return { otp: randomOtp, expiresAt };
    },
    [persist]
  );

  const rejectPasswordReset = useCallback(
    (requestId: string, reason?: string) => {
      persist((prev) => ({
        ...prev,
        passwordResets: prev.passwordResets.map((r) =>
          r.requestId === requestId
            ? {
                ...r,
                status: 'REJECTED',
                completedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              }
            : r
        ),
      }));
      setFeedbackMessage(`Password reset request ${requestId} was rejected: ${reason || 'Physical ID not presented'}.`);
    },
    [persist]
  );

  const pingWorkstation = useCallback(
    (workstationId: string) => {
      const latency = Number((Math.random() * 2 + 0.8).toFixed(1));
      persist((prev) => ({
        ...prev,
        workstations: prev.workstations.map((w) =>
          w.id === workstationId
            ? {
                ...w,
                lastPingMs: latency,
                lastSeen: 'Just now',
                status: 'ONLINE',
              }
            : w
        ),
      }));
      setFeedbackMessage(`Workstation ${workstationId} pinged: ${latency} ms latency. Link healthy.`);
    },
    [persist]
  );

  const toggleWorkstationStatus = useCallback(
    (workstationId: string, status: WorkstationStatus) => {
      persist((prev) => ({
        ...prev,
        workstations: prev.workstations.map((w) => (w.id === workstationId ? { ...w, status } : w)),
      }));
      setFeedbackMessage(`Workstation ${workstationId} status updated to ${status}.`);
    },
    [persist]
  );

  const updatePeripheralStatus = useCallback(
    (assetId: string, status: HardwarePeripheralItem['status']) => {
      persist((prev) => ({
        ...prev,
        peripherals: prev.peripherals.map((p) =>
          p.assetId === assetId
            ? {
                ...p,
                status,
                lastServicedDate: new Date().toISOString().slice(0, 10),
              }
            : p
        ),
      }));
      setFeedbackMessage(`Peripheral ${assetId} maintenance logged: ${status}.`);
    },
    [persist]
  );

  const restartAccessPoint = useCallback(
    (apId: string) => {
      persist((prev) => ({
        ...prev,
        accessPoints: prev.accessPoints.map((ap) =>
          ap.apId === apId ? { ...ap, status: 'ONLINE', signalQualityPercent: 100 } : ap
        ),
      }));
      setFeedbackMessage(`Access point ${apId} soft-reboot command transmitted. Radio re-calibrated.`);
    },
    [persist]
  );

  return {
    tickets: state.tickets,
    workstations: state.workstations,
    accessPoints: state.accessPoints,
    passwordResets: state.passwordResets,
    peripherals: state.peripherals,
    licenses: state.licenses,
    ticketFilter,
    searchQuery,
    feedbackMessage,
    isLoaded,
    setTicketFilter,
    setSearchQuery,
    setFeedbackMessage,
    resolveTicket,
    updateTicketStatus,
    createTicket,
    verifyInPersonAndDispatchOtp,
    rejectPasswordReset,
    pingWorkstation,
    toggleWorkstationStatus,
    updatePeripheralStatus,
    restartAccessPoint,
  };
}
