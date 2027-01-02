'use client';

import React, { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AuthenticatedLayout, AuthenticatedUser } from '@/components/layout/authenticated-layout';
import { ActorCode, getActorDisplayName } from '@mafed/shared';
import { ShieldAlert, ArrowLeft, LogOut, Loader2, WifiOff, RefreshCw } from 'lucide-react';
import { fetchAuthMe, primeAuthMeAnswer } from '@/lib/auth-me';
import { LanguageProvider, rememberLanguage, type Language, type Words } from '@/lib/i18n';
import { NightMode, NightWhileWaiting } from './night-mode';
import { seedClientCache } from '@/lib/client-cache';
import { FirstAnswersProvider } from '@/lib/first-answers';
import type { FirstAnswers } from '@/lib/server/first-answers';
import { firstPageReads, prefetchPageReads } from '@/lib/shared-role-store';
import { earlyReadScript } from '@/lib/early-read';
import { performClientLogoutCleanup, performServerLogoutAndCleanup } from '@/lib/logout-cleanup';

/**
 * Outcome of verifying the session with the server:
 * - unauthenticated (401 / no user): the session is genuinely invalid or expired -> sign-in.
 * - forbidden (403): authenticated, but the account may not use the console (e.g. ACCOUNT_INACTIVE).
 * - unavailable (5xx, other statuses, network failure): the server could not answer. This says nothing
 *   about the session, so it is NOT destroyed; the check is retried and nothing protected is rendered
 *   until the server has verified the session at least once.
 */
type VerificationProblem = { kind: 'forbidden'; message: string } | { kind: 'unavailable'; status: number | null };

/** Automatic re-verification delays while the server is unavailable: 3 s, 6 s, 12 s, then every 30 s. */
const RETRY_DELAYS_MS = [3_000, 6_000, 12_000, 30_000];

const NO_ANSWERS = {};

interface RouteAccessRule {
  pathPrefix: string;
  allowedActors: ActorCode[];
  title: string;
}

const ROUTE_ACCESS_RULES: RouteAccessRule[] = [
  // Admins use the Super Admin console too (no account creation, roles, keys or backups; enforced by the API).
  { pathPrefix: '/admin/super/security', allowedActors: [ActorCode.ACT_01], title: 'Security' },
  { pathPrefix: '/admin/super/translations', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_02], title: 'Translations' },
  { pathPrefix: '/admin/super/sms', allowedActors: [ActorCode.ACT_01], title: 'SMS' },
  { pathPrefix: '/admin/super/student-exit', allowedActors: [ActorCode.ACT_01], title: 'Graduation and Transfer Approval' },
  { pathPrefix: '/admin/super/backups', allowedActors: [ActorCode.ACT_01], title: 'Database Backups' },
  { pathPrefix: '/admin/super/keleme', allowedActors: [ActorCode.ACT_01], title: 'Keleme' },
  { pathPrefix: '/admin/super/profile', allowedActors: [ActorCode.ACT_01], title: 'Profile' },
  { pathPrefix: '/admin/super', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_02], title: 'Super Admin' },
  { pathPrefix: '/roles', allowedActors: [ActorCode.ACT_01], title: 'Roles and Permissions' },
  { pathPrefix: '/sessions', allowedActors: [ActorCode.ACT_01], title: 'Sign-ins and Locked Accounts' },
  { pathPrefix: '/audit', allowedActors: [ActorCode.ACT_01], title: 'Activity History' },
  { pathPrefix: '/admin/facilities', allowedActors: [ActorCode.ACT_02, ActorCode.ACT_03], title: 'Facilities Scheduling' },
  { pathPrefix: '/admin', allowedActors: [ActorCode.ACT_02, ActorCode.ACT_03], title: 'Administration' },
  { pathPrefix: '/director', allowedActors: [ActorCode.ACT_03], title: 'Director' },
  { pathPrefix: '/registrar', allowedActors: [ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01], title: 'Registrar' },
  { pathPrefix: '/admissions/applications', allowedActors: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_07, ActorCode.ACT_03], title: 'Application' },
  { pathPrefix: '/admissions/portal', allowedActors: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03], title: 'Admissions' },
  { pathPrefix: '/admissions', allowedActors: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03], title: 'Admissions' },
  { pathPrefix: '/hr', allowedActors: [ActorCode.ACT_06, ActorCode.ACT_03], title: 'Human Resources' },
  { pathPrefix: '/finance', allowedActors: [ActorCode.ACT_07, ActorCode.ACT_03], title: 'Finance' },
  { pathPrefix: '/teacher/department', allowedActors: [ActorCode.ACT_09], title: 'Department Head' },
  { pathPrefix: '/teacher/grade', allowedActors: [ActorCode.ACT_10], title: 'Head of Grade' },
  { pathPrefix: '/teacher', allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10], title: 'Teacher' },
  { pathPrefix: '/department-head', allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10], title: 'Teacher Portal Redirect' },
  { pathPrefix: '/grade-head', allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10], title: 'Teacher Portal Redirect' },
  { pathPrefix: '/student', allowedActors: [ActorCode.ACT_11], title: 'Student Portal' },
  { pathPrefix: '/parent', allowedActors: [ActorCode.ACT_12], title: 'Parent & Guardian Portal' },
  { pathPrefix: '/applicant', allowedActors: [ActorCode.ACT_13], title: 'My Application' },
  { pathPrefix: '/it-support', allowedActors: [ActorCode.ACT_14], title: 'IT Support' },
  { pathPrefix: '/board', allowedActors: [ActorCode.ACT_15, ActorCode.ACT_03], title: 'School Board' },
  { pathPrefix: '/dashboard', allowedActors: Object.values(ActorCode), title: 'Workspace Router' },
  { pathPrefix: '/profile', allowedActors: Object.values(ActorCode), title: 'Account Profile' },
  { pathPrefix: '/messages', allowedActors: Object.values(ActorCode), title: 'Messages' },
];

const FAMILY: ActorCode[] = [ActorCode.ACT_11, ActorCode.ACT_12];

/** The signed-in person as the console uses it, from the user in the answer of /auth/me. */
function toConsoleUser(serverUser: any): AuthenticatedUser {
  const displayName = serverUser.name || serverUser.username || 'User';
  const parts = displayName.trim().split(/\s+/);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : displayName.substring(0, 2).toUpperCase();

  return {
    id: serverUser.id,
    username: serverUser.username,
    name: displayName,
    firstName: typeof serverUser.firstName === 'string' && serverUser.firstName.trim() ? serverUser.firstName.trim() : undefined,
    email: serverUser.email || '',
    actorCode: serverUser.actorCode as ActorCode,
    roleTitle: serverUser.roleTitle || 'Institutional User',
    scope: serverUser.department || 'MAFED Academy Campus',
    avatarInitials: initials,
    dashboardUrl: serverUser.dashboardUrl || '/dashboard',
    roles: Array.isArray(serverUser.roles) ? serverUser.roles : [serverUser.actorCode],
    appointments: Array.isArray(serverUser.appointments) ? serverUser.appointments : [],
    studentStatus: typeof serverUser.studentStatus === 'string' ? serverUser.studentStatus : undefined,
  };
}

/** The frame of every signed-in page. `first`: what the server already read for this page, when it did. */
export function AuthenticatedShell({ first, language = 'en', words = null, children }: { first: FirstAnswers | null; language?: Language; words?: Words | null; children: React.ReactNode }) {
  const pathname = usePathname() || '/dashboard';
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<AuthenticatedUser | null>(() => {
    const user = (first?.session as { user?: any } | undefined)?.user;
    if (!user) return null;
    const known = toConsoleUser(user);
    if (typeof window !== 'undefined') {
      // Already checked by the server for this very page: the browser does not ask for the same things again.
      try {
        localStorage.setItem('mafed_user_session', JSON.stringify(known));
      } catch {
        /* storage unavailable: the answers are simply asked for again */
      }
      primeAuthMeAnswer(first!.session);
      for (const [url, answer] of Object.entries(first!.answers)) seedClientCache(url, answer);
    }
    return known;
  });
  const [isLoaded, setIsLoaded] = useState(currentUser !== null);
  const [problem, setProblem] = useState<VerificationProblem | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const failedAttemptsRef = useRef(0);
  const firstReadsStarted = useRef(false);

  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    // On a reload, ask for the page's data at the same time as the session check instead of after it. The
    // API authorizes each of these reads itself, and nothing is rendered until the session is verified.
    if (!firstReadsStarted.current) {
      firstReadsStarted.current = true;
      if (localStorage.getItem('mafed_user_session')) prefetchPageReads(pathname);
    }

    const markUnavailable = (status: number | null) => {
      if (!active) return;
      // Keep the session cookie and the cached profile: a server failure is not a sign-out.
      setProblem({ kind: 'unavailable', status });
      setIsLoaded(true);
      const delay = RETRY_DELAYS_MS[Math.min(failedAttemptsRef.current, RETRY_DELAYS_MS.length - 1)];
      failedAttemptsRef.current += 1;
      retryTimer = setTimeout(() => setRetryNonce((n) => n + 1), delay);
    };

    async function verifySessionWithServer() {
      try {
        const res = await fetchAuthMe();
        if (!res.ok) {
          if (res.status === 401) {
            // Genuinely missing, invalid or expired session.
            performClientLogoutCleanup();
            if (active) {
              setCurrentUser(null);
              setProblem(null);
              setIsLoaded(true);
              router.replace('/login');
            }
            return;
          }
          if (res.status === 403) {
            // Authenticated but refused (e.g. inactive account): not the same as signed out.
            localStorage.removeItem('mafed_user_session');
            if (active) {
              setCurrentUser(null);
              setProblem({
                kind: 'forbidden',
                message:
                  (typeof res.data?.error?.message === 'string' && res.data.error.message) ||
                  'Your account is not permitted to access the institutional console.',
              });
              setIsLoaded(true);
            }
            return;
          }
          markUnavailable(res.status);
          return;
        }
        const data = res.data;
        const serverUser = data?.user;
        if (!serverUser?.actorCode) {
          performClientLogoutCleanup();
          if (active) {
            setCurrentUser(null);
            setIsLoaded(true);
            router.replace('/login');
          }
          return;
        }

        if (serverUser.mustChangePassword) {
          if (active) {
            setIsLoaded(true);
            router.replace('/change-password');
          }
          return;
        }

        const hydratedUser = toConsoleUser(serverUser);
        localStorage.setItem('mafed_user_session', JSON.stringify(hydratedUser));
        if (active) {
          failedAttemptsRef.current = 0;
          // The console is a large first render. As a transition React does it in small pieces, so a phone keeps
          // answering touches meanwhile.
          startTransition(() => {
            setProblem(null);
            setCurrentUser(hydratedUser);
            setIsLoaded(true);
          });
        }
      } catch {
        // Network failure (offline, proxy unreachable): recoverable, the session is kept.
        markUnavailable(null);
      }
    }

    verifySessionWithServer();

    // Prevent stale authenticated pages restored from browser back/forward cache after logout.
    const handlePageShow = (evt: PageTransitionEvent) => {
      if (!evt.persisted) return;
      fetchAuthMe({ force: true })
        .then((res) => {
          if (!active) return;
          if (res.status === 401 || (res.ok && !res.data?.user?.actorCode)) {
            performClientLogoutCleanup();
            setCurrentUser(null);
            setProblem(null);
            router.replace('/login');
          }
        })
        .catch(() => {});
    };
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [pathname, router, retryNonce]);

  const retryNow = () => {
    failedAttemptsRef.current = 0;
    setRetryNonce((n) => n + 1);
  };

  // Only the student and parent pages exist in other languages and have night colours; staff pages stay as they are whatever
  // the device remembers.
  const translated = currentUser !== null && FAMILY.includes(currentUser.actorCode);
  useEffect(() => {
    if (isLoaded && !translated) document.documentElement.classList.remove('dark');
  }, [isLoaded, translated]);
  useEffect(() => () => document.documentElement.classList.remove('dark'), []);

  // The server sends the words of the chosen language with the page.
  const chooseLanguage = useCallback(
    (chosen: Language) => {
      rememberLanguage(chosen);
      startTransition(() => router.refresh());
    },
    [router],
  );

  const handleSignOutAndSwitch = async () => {
    await performServerLogoutAndCleanup();
    setCurrentUser(null);
    router.replace('/login');
  };

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-stitch-bg flex items-center justify-center">
        <NightWhileWaiting actors={FAMILY} />
        <script dangerouslySetInnerHTML={{ __html: earlyReadScript(['/api/v1/auth/me', ...firstPageReads(pathname)], true) }} />
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-stitch-primary" />
          <span className="text-xs font-semibold text-slate-500">Verifying server session...</span>
        </div>
      </div>
    );
  }

  if (problem?.kind === 'forbidden') {
    return (
      <div className="min-h-screen bg-stitch-bg flex items-center justify-center px-4" role="alert">
        <div className="max-w-md text-center flex flex-col items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center border border-red-200">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 font-heading">Account access restricted</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{problem.message}</p>
          <p className="text-xs text-slate-500">Contact the school administration if you believe this is a mistake.</p>
          <button
            onClick={handleSignOutAndSwitch}
            className="ui-cta mt-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 hover:shadow-sm text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </div>
    );
  }

  if (!currentUser && problem?.kind === 'unavailable') {
    // Never verified in this page load: show nothing protected, only a recoverable error.
    return (
      <div className="min-h-screen bg-stitch-bg flex items-center justify-center px-4" role="alert">
        <div className="max-w-md text-center flex flex-col items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
            <WifiOff className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 font-heading">Unable to reach the server</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your session could not be verified because the server is temporarily unavailable
            {problem.status ? ` (HTTP ${problem.status})` : ''}. You have not been signed out. Retrying automatically…
          </p>
          <button
            onClick={retryNow}
            className="mt-2 px-4 py-2.5 rounded-xl bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry now</span>
          </button>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return null;
  }

  const connectionBanner =
    problem?.kind === 'unavailable' ? (
      <div
        role="status"
        className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800"
      >
        <span className="flex items-center gap-2">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          Connection to the server was interrupted{problem.status ? ` (HTTP ${problem.status})` : ''}. You are still
          signed in; retrying automatically…
        </span>
        <button onClick={retryNow} className="font-bold underline cursor-pointer shrink-0">
          Retry now
        </button>
      </div>
    ) : null;

  // Whole path segments only: '/teacher/grade' (Head of Grade desk) must not capture '/teacher/gradebook'
  // (every teacher's Classroom Gradebook).
  const matchedRule = ROUTE_ACCESS_RULES.find(
    (r) => pathname === r.pathPrefix || pathname.startsWith(`${r.pathPrefix}/`),
  );
  const nowMs = Date.now();
  const isAppointmentCurrentlyActive = (apt: NonNullable<AuthenticatedUser['appointments']>[number]) => {
    if (apt.status !== 'Active') return false;
    if (apt.startDate) {
      const startMs = Date.parse(apt.startDate);
      if (!Number.isNaN(startMs) && startMs > nowMs) return false;
    }
    if (apt.endDate) {
      const normalizedEnd = /^\d{4}-\d{2}-\d{2}$/.test(apt.endDate)
        ? `${apt.endDate}T23:59:59.999Z`
        : apt.endDate;
      const endMs = Date.parse(normalizedEnd);
      if (!Number.isNaN(endMs) && endMs < nowMs) return false;
    }
    return true;
  };
  const isTeacherPortalUser =
    currentUser.actorCode === ActorCode.ACT_08 ||
    currentUser.actorCode === ActorCode.ACT_09 ||
    currentUser.actorCode === ActorCode.ACT_10;
  const effectiveUserActors = new Set<string>([
    currentUser.actorCode,
    ...(currentUser.roles ?? []).filter(
      (r) => !(isTeacherPortalUser && (r === ActorCode.ACT_09 || r === ActorCode.ACT_10)),
    ),
  ]);
  if (isTeacherPortalUser) {
    effectiveUserActors.delete(ActorCode.ACT_09);
    effectiveUserActors.delete(ActorCode.ACT_10);
  }
  for (const apt of currentUser.appointments ?? []) {
    if (isAppointmentCurrentlyActive(apt)) {
      if (apt.appointmentType === 'DepartmentHead') effectiveUserActors.add(ActorCode.ACT_09);
      if (apt.appointmentType === 'HeadOfGrade') effectiveUserActors.add(ActorCode.ACT_10);
    }
  }
  const isAccessDenied =
    matchedRule && !matchedRule.allowedActors.some((actor) => effectiveUserActors.has(actor));

  if (isAccessDenied && matchedRule) {
    return (
      <AuthenticatedLayout user={currentUser}>
        <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4">
          <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-5 border border-red-200 shadow-xs">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 font-heading tracking-tight">
            Unauthorized Role Access
          </h2>
          <p className="text-sm text-slate-600 max-w-md mt-2 leading-relaxed">
            Access to <strong className="text-slate-900">{matchedRule.title}</strong> is strictly limited to authorized roles. Your session role{' '}
            <span className="text-xs font-bold bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              {getActorDisplayName(currentUser.actorCode, currentUser.roleTitle)}
            </span>{' '}
            does not permit this route.
          </p>

          <div className="mt-7 flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => router.replace(currentUser.dashboardUrl || '/dashboard')}
              className="px-5 py-2.5 rounded-xl bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Authorized Workspace</span>
            </button>

            <button
              onClick={handleSignOutAndSwitch}
              className="ui-cta px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 hover:shadow-sm text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      </AuthenticatedLayout>
    );
  }

  return (
    <LanguageProvider language={translated ? language : 'en'} words={translated ? words : null} choose={translated ? chooseLanguage : undefined}>
      {translated && <NightMode />}
      <FirstAnswersProvider answers={first?.answers ?? NO_ANSWERS} at={first?.at ?? null}>
        <AuthenticatedLayout user={currentUser} phone={first?.phone}>
          {connectionBanner}
          {children}
        </AuthenticatedLayout>
      </FirstAnswersProvider>
    </LanguageProvider>
  );
}
