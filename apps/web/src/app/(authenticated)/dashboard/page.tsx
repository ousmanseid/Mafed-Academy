'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, ShieldAlert, WifiOff, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { fetchAuthMe } from '@/lib/auth-me';

/**
 * Re-check delays while the server cannot answer: 3 s, 6 s, 12 s, then every 30 s
 * (the same schedule as the authenticated layout).
 */
const RETRY_DELAYS_MS = [3000, 6000, 12000, 30000];

/**
 * What the page shows when it cannot direct the user to a workspace:
 * - unmapped: the session is valid but no workspace is mapped for the role.
 * - forbidden (403): authenticated but refused. The server's decision is shown, never bypassed.
 * - unavailable (5xx, any other non-401 status, network failure): the server could not answer.
 *   That says nothing about the session, so the user is NOT sent to the login page.
 * HTTP 401 alone means the session is missing, invalid or expired, and leads to /login.
 */
type DashboardProblem =
  | { kind: 'unmapped'; message: string }
  | { kind: 'forbidden'; message: string }
  | { kind: 'unavailable'; status: number | null };

/**
 * Single-Role Portal Router
 * Cross-actor portal switching is permanently disabled. Authenticated users
 * are automatically directed to their server-assigned institutional console.
 */
export default function DashboardRedirectPage() {
  const router = useRouter();
  const [problem, setProblem] = useState<DashboardProblem | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const failedAttemptsRef = useRef(0);

  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const markUnavailable = (status: number | null) => {
      if (!active) return;
      // Keep the session cookie and the cached profile: a server failure is not a sign-out.
      setProblem({ kind: 'unavailable', status });
      const delay = RETRY_DELAYS_MS[Math.min(failedAttemptsRef.current, RETRY_DELAYS_MS.length - 1)];
      failedAttemptsRef.current += 1;
      retryTimer = setTimeout(() => setRetryNonce((n) => n + 1), delay);
    };

    fetchAuthMe()
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          if (res.status === 401) {
            // Genuinely missing, invalid or expired session.
            localStorage.removeItem('mafed_user_session');
            router.replace('/login');
            return;
          }
          if (res.status === 403) {
            setProblem({
              kind: 'forbidden',
              message:
                (typeof res.data?.error?.message === 'string' && res.data.error.message) ||
                'Your account is not permitted to access the institutional console.',
            });
            return;
          }
          markUnavailable(res.status);
          return;
        }
        failedAttemptsRef.current = 0;
        setProblem(null);
        const data = res.data;
        if (!data?.user) return;
        if (data.user.mustChangePassword) {
          router.replace('/change-password');
          return;
        }
        const target = data.user.dashboardUrl;
        if (target && target !== '/dashboard') {
          router.replace(target);
        } else {
          setProblem({ kind: 'unmapped', message: 'No institutional workspace is mapped for your role.' });
        }
      })
      .catch(() => markUnavailable(null));

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [router, retryNonce]);

  const retryNow = () => {
    failedAttemptsRef.current = 0;
    setRetryNonce((n) => n + 1);
  };

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-600 p-6">
      {problem?.kind === 'unavailable' ? (
        <div
          role="alert"
          className="max-w-md text-center space-y-3 bg-white border border-amber-200 rounded-2xl p-6"
        >
          <WifiOff className="w-8 h-8 text-amber-600 mx-auto" />
          <p className="text-sm font-bold text-slate-900">Unable to reach the server</p>
          <p className="text-xs text-slate-500">
            Your workspace could not be resolved because the server is temporarily unavailable
            {problem.status ? ` (HTTP ${problem.status})` : ''}. You have not been signed out. Retrying
            automatically…
          </p>
          <button
            onClick={retryNow}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#144D3D] text-white text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry now</span>
          </button>
        </div>
      ) : problem?.kind === 'forbidden' ? (
        <div role="alert" className="max-w-md text-center space-y-3 bg-white border border-slate-200 rounded-2xl p-6">
          <ShieldAlert className="w-8 h-8 text-red-600 mx-auto" />
          <p className="text-sm font-bold text-slate-900">Account access restricted</p>
          <p className="text-xs text-slate-500">{problem.message}</p>
        </div>
      ) : problem?.kind === 'unmapped' ? (
        <div className="max-w-md text-center space-y-3 bg-white border border-slate-200 rounded-2xl p-6">
          <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" />
          <p className="text-sm font-bold text-slate-900">Workspace Resolution Error</p>
          <p className="text-xs text-slate-500">{problem.message}</p>
          <Link href="/login" className="inline-block px-4 py-2 rounded-xl bg-[#144D3D] text-white text-xs font-bold">
            Return to Sign In
          </Link>
        </div>
      ) : (
        <>
          <Loader2 className="w-7 h-7 animate-spin text-[#144D3D]" />
          <p className="text-xs font-semibold">Directing you to your authorized institutional workspace...</p>
        </>
      )}
    </div>
  );
}
