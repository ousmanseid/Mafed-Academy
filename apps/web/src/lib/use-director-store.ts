'use client';

import { useState, useCallback } from 'react';
import {
  DirectorProfile,
  ExecutiveAppealItem,
  LeadershipAppointmentItem,
  InstitutionalMetrics,
  DirectorCircular,
  INITIAL_DIRECTOR_PROFILE,
  INITIAL_EXECUTIVE_APPEALS,
  INITIAL_LEADERSHIP_APPOINTMENTS,
  INITIAL_INSTITUTIONAL_METRICS,
  INITIAL_DIRECTOR_CIRCULARS,
} from './director-data';

const STORAGE_PREFIX = 'mafed_director_';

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
    // storage quota fallback
  }
}

export function useDirectorStore() {
  const [profile, setProfileState] = useState<DirectorProfile>(() =>
    getStored('profile', INITIAL_DIRECTOR_PROFILE)
  );

  const [appeals, setAppealsState] = useState<ExecutiveAppealItem[]>(() =>
    getStored('appeals', INITIAL_EXECUTIVE_APPEALS)
  );

  const [appointments, setAppointmentsState] = useState<LeadershipAppointmentItem[]>(() =>
    getStored('appointments', INITIAL_LEADERSHIP_APPOINTMENTS)
  );

  const [metrics, setMetricsState] = useState<InstitutionalMetrics>(() =>
    getStored('metrics', INITIAL_INSTITUTIONAL_METRICS)
  );

  const [circulars, setCircularsState] = useState<DirectorCircular[]>(() =>
    getStored('circulars', INITIAL_DIRECTOR_CIRCULARS)
  );

  const setAppeals = useCallback((updater: (prev: ExecutiveAppealItem[]) => ExecutiveAppealItem[]) => {
    setAppealsState((prev) => {
      const next = updater(prev);
      setStored('appeals', next);
      return next;
    });
  }, []);

  const setAppointments = useCallback((updater: (prev: LeadershipAppointmentItem[]) => LeadershipAppointmentItem[]) => {
    setAppointmentsState((prev) => {
      const next = updater(prev);
      setStored('appointments', next);
      return next;
    });
  }, []);

  const setCirculars = useCallback((updater: (prev: DirectorCircular[]) => DirectorCircular[]) => {
    setCircularsState((prev) => {
      const next = updater(prev);
      setStored('circulars', next);
      return next;
    });
  }, []);

  // 1. WF-14: Executive Appeal Resolution
  const resolveAppeal = useCallback(
    (appealId: string, decision: 'APPROVED' | 'REJECTED', notes: string) => {
      setAppeals((prev) =>
        prev.map((a) =>
          a.id === appealId || a.ticketNumber === appealId
            ? {
                ...a,
                status: decision,
                decisionDate: new Date().toISOString().split('T')[0]!,
                decisionRationale: notes,
                decidedByDirector: profile.fullName,
              }
            : a
        )
      );
    },
    [profile.fullName, setAppeals]
  );

  // 2. WF-13 & BR-021: Activate Leadership Appointment
  const activateAppointment = useCallback(
    (appointmentId: string) => {
      setAppointments((prev) =>
        prev.map((apt) =>
          apt.id === appointmentId || apt.appointmentRef === appointmentId
            ? { ...apt, status: 'Active', appointedAt: new Date().toISOString().split('T')[0]! }
            : apt
        )
      );
    },
    [setAppointments]
  );

  // 3. WF-13: Revoke Leadership Appointment (Mandatory Audited Reason)
  const revokeAppointment = useCallback(
    (appointmentId: string, reason: string) => {
      setAppointments((prev) =>
        prev.map((apt) =>
          apt.id === appointmentId || apt.appointmentRef === appointmentId
            ? {
                ...apt,
                status: 'Revoked',
                revocationReason: reason,
                revokedAt: new Date().toISOString().split('T')[0]!,
              }
            : apt
        )
      );
    },
    [setAppointments]
  );

  // 4. IC-11: Create / Draft New Leadership Appointment
  const createAppointment = useCallback(
    (
      leaderName: string,
      roleTitle: 'Department Head' | 'Head of Grade' | 'Academic Supervisor' | 'Curriculum Coordinator',
      departmentOrGrade: string,
      startDate: string,
      endDate: string
    ) => {
      const refNum = Math.floor(Math.random() * 800) + 100;
      const refCode = `APT-2026-0${refNum}`;
      const staffId = `STF-LDR-0${refNum}`;

      const newApt: LeadershipAppointmentItem = {
        id: `apt-${Date.now()}`,
        appointmentRef: refCode,
        leaderName,
        staffId,
        roleTitle,
        departmentOrGrade,
        startDate,
        endDate,
        status: 'Draft',
        appointedBy: profile.fullName,
        appointedAt: new Date().toISOString().split('T')[0]!,
      };

      setAppointments((prev) => [newApt, ...prev]);
      return newApt;
    },
    [profile.fullName, setAppointments]
  );

  // 5. COM-01: Publish Official Director Circular
  const publishDirectorCircular = useCallback(
    (
      title: string,
      summary: string,
      content: string,
      targetAudience: 'All School Community' | 'Faculty & Staff' | 'Parents & Guardians' | 'Secondary Scholars',
      isUrgent?: boolean
    ) => {
      const randNum = Math.floor(Math.random() * 900) + 100;
      const circCode = `DIR-CIR-2026-${String(randNum).padStart(3, '0')}`;

      const newCirc: DirectorCircular = {
        id: `dc-${Date.now()}`,
        circularNumber: circCode,
        title,
        summary,
        content,
        targetAudience,
        publishedDate: new Date().toISOString().split('T')[0]!,
        isUrgent,
        signedBy: profile.fullName,
      };

      setCirculars((prev) => [newCirc, ...prev]);
      return newCirc;
    },
    [profile.fullName, setCirculars]
  );

  // 6. Update Profile
  const updateProfile = useCallback((phone: string, executiveStatement: string) => {
    setProfileState((prev) => {
      const next = { ...prev, phone, executiveStatement };
      setStored('profile', next);
      return next;
    });
  }, []);

  return {
    profile,
    appeals,
    appointments,
    metrics,
    circulars,
    resolveAppeal,
    activateAppointment,
    revokeAppointment,
    createAppointment,
    publishDirectorCircular,
    updateProfile,
  };
}
