'use client';

import { clearAuthMeCache } from './auth-me';
import { clearAllClientCaches } from './client-cache';
import { clearAllStudentState } from './use-student-store';

export const LOGOUT_EVENT = 'mafed:logout';

const KNOWN_STORAGE_KEYS = [
  'mafed_user_session',
  'mafed_saved_identifier',
  'mafed_admin_store_v1',
  'mafed_board_store_v1',
  'mafed_finance_store_v1',
];

/**
 * Synchronously clears all user-scoped memory caches, persisted local/session storage,
 * and signals active SSE streams to terminate before navigating away on sign-out.
 */
export function performClientLogoutCleanup(): void {
  clearAuthMeCache();
  clearAllClientCaches();
  clearAllStudentState();

  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(LOGOUT_EVENT));

  try {
    for (const key of KNOWN_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('mafed_')) {
        window.localStorage.removeItem(key);
      }
    }
    for (let i = window.sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith('mafed_')) {
        window.sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Storage access may be restricted in hardened browser modes
  }
}

export async function performServerLogoutAndCleanup(): Promise<void> {
  performClientLogoutCleanup();
  try {
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
    });
  } catch {
    // Even if network fails, client state must stay cleared
  }
  performClientLogoutCleanup();
}
