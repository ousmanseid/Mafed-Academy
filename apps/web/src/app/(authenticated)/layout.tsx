'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AuthenticatedLayout, AuthenticatedUser } from '@/components/layout/authenticated-layout';
import { ActorCode } from '@mafed/shared';
import { ShieldAlert, ArrowLeft, LogOut, Loader2 } from 'lucide-react';

interface RouteAccessRule {
  pathPrefix: string;
  allowedActors: ActorCode[];
  title: string;
}

const ROUTE_ACCESS_RULES: RouteAccessRule[] = [
  { pathPrefix: '/admin/super', allowedActors: [ActorCode.ACT_01], title: 'Super Administrator Command Console' },
  { pathPrefix: '/roles', allowedActors: [ActorCode.ACT_01], title: 'Role & Authority Management' },
  { pathPrefix: '/sessions', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_14], title: 'Session Telemetry & Lockouts' },
  { pathPrefix: '/audit', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_16], title: 'System Audit Trail' },
  { pathPrefix: '/admin/facilities', allowedActors: [ActorCode.ACT_02, ActorCode.ACT_03], title: 'Facilities Scheduling' },
  { pathPrefix: '/admin', allowedActors: [ActorCode.ACT_02, ActorCode.ACT_03], title: 'Administrator Operations Console' },
  { pathPrefix: '/director', allowedActors: [ActorCode.ACT_03], title: 'School Director Executive Console' },
  { pathPrefix: '/registrar', allowedActors: [ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01], title: 'Registrar Official Docket' },
  { pathPrefix: '/admissions/applications', allowedActors: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_07, ActorCode.ACT_03], title: 'Application Dossier & Verification' },
  { pathPrefix: '/admissions/portal', allowedActors: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03], title: 'Admission Officer Portal' },
  { pathPrefix: '/admissions', allowedActors: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03], title: 'Admission Office Console' },
  { pathPrefix: '/hr', allowedActors: [ActorCode.ACT_06, ActorCode.ACT_03], title: 'Human Resources Console' },
  { pathPrefix: '/finance', allowedActors: [ActorCode.ACT_07, ActorCode.ACT_03], title: 'Finance & Bursar Console' },
  { pathPrefix: '/teacher/department', allowedActors: [ActorCode.ACT_09], title: 'Department Head Desk (Teacher Portal)' },
  { pathPrefix: '/teacher/grade', allowedActors: [ActorCode.ACT_10], title: 'Head of Grade Desk (Teacher Portal)' },
  { pathPrefix: '/teacher', allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10], title: 'Teacher Classroom Workspace' },
  { pathPrefix: '/department-head', allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10], title: 'Teacher Portal Redirect' },
  { pathPrefix: '/grade-head', allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10], title: 'Teacher Portal Redirect' },
  { pathPrefix: '/student', allowedActors: [ActorCode.ACT_11], title: 'Student Portal' },
  { pathPrefix: '/parent', allowedActors: [ActorCode.ACT_12], title: 'Parent & Guardian Portal' },
  { pathPrefix: '/applicant', allowedActors: [ActorCode.ACT_13], title: 'Applicant Tracking Dashboard' },
  { pathPrefix: '/it-support', allowedActors: [ActorCode.ACT_14], title: 'IT Support Helpdesk Console' },
  { pathPrefix: '/board', allowedActors: [ActorCode.ACT_15, ActorCode.ACT_03], title: 'School Board Committee Portal' },
  { pathPrefix: '/auditor', allowedActors: [ActorCode.ACT_16], title: 'Auditor & Inspector Oversight' },
  { pathPrefix: '/dashboard', allowedActors: Object.values(ActorCode), title: 'Workspace Router' },
  { pathPrefix: '/profile', allowedActors: Object.values(ActorCode), title: 'Account Profile' },
];

export default function AuthenticatedGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/dashboard';
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<AuthenticatedUser | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let active = true;

    async function verifySessionWithServer() {
      try {
        const res = await fetch('/api/v1/auth/me', {
          cache: 'no-store',
          credentials: 'include',
        });
        if (!res.ok) {
          localStorage.removeItem('mafed_user_session');
          if (active) {
            setCurrentUser(null);
            setIsLoaded(true);
            router.replace('/login');
          }
          return;
        }
        const data = await res.json();
        const serverUser = data?.user;
        if (!serverUser?.actorCode) {
          localStorage.removeItem('mafed_user_session');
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

        const displayName = serverUser.name || serverUser.username || 'User';
        const parts = displayName.trim().split(/\s+/);
        const initials =
          parts.length >= 2
            ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
            : displayName.substring(0, 2).toUpperCase();

        const hydratedUser: AuthenticatedUser = {
          id: serverUser.id,
          username: serverUser.username,
          name: displayName,
          email: serverUser.email || '',
          actorCode: serverUser.actorCode as ActorCode,
          roleTitle: serverUser.roleTitle || 'Institutional User',
          scope: serverUser.department || 'MAFED Academy Campus',
          avatarInitials: initials,
          dashboardUrl: serverUser.dashboardUrl || '/dashboard',
          roles: Array.isArray(serverUser.roles) ? serverUser.roles : [serverUser.actorCode],
          appointments: Array.isArray(serverUser.appointments) ? serverUser.appointments : [],
        };

        localStorage.setItem('mafed_user_session', JSON.stringify(hydratedUser));
        if (active) {
          setCurrentUser(hydratedUser);
          setIsLoaded(true);
        }
      } catch {
        if (active) {
          setCurrentUser(null);
          setIsLoaded(true);
          router.replace('/login');
        }
      }
    }

    verifySessionWithServer();
    return () => {
      active = false;
    };
  }, [pathname, router]);

  const handleSignOutAndSwitch = async () => {
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' });
    } catch { }
    localStorage.removeItem('mafed_user_session');
    router.replace('/login');
  };

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-stitch-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-stitch-primary" />
          <span className="text-xs font-semibold text-slate-500">Verifying server session...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return null;
  }

  const matchedRule = ROUTE_ACCESS_RULES.find((r) => pathname.startsWith(r.pathPrefix));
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
            <span className="font-mono text-xs font-bold bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              {currentUser.actorCode} ({currentUser.roleTitle})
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
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </AuthenticatedLayout>
    );
  }

  return <AuthenticatedLayout user={currentUser}>{children}</AuthenticatedLayout>;
}
