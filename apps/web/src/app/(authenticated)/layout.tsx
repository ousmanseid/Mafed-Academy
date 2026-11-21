'use client';

import React, { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AuthenticatedLayout,
  AuthenticatedUser,
} from '@/components/layout/authenticated-layout';
import { CommandPalette } from '@/components/layout/command-palette';
import { NotificationDrawer } from '@/components/layout/notification-drawer';
import { ActorCode } from '@mafed/shared';
import { ShieldAlert, ArrowLeft, Lock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

const DEFAULT_USER: AuthenticatedUser = {
  id: 'usr-act-01',
  name: 'Dawit Tadesse Bekele',
  email: 'superadmin@mafed.edu.et',
  actorCode: ActorCode.ACT_01,
  roleTitle: 'Super Administrator',
  scope: 'Bole Campus (All Institutional Systems)',
  avatarInitials: 'DT',
};

// RBAC Route Permission Registry
const ROUTE_PERMISSIONS: { pathPrefix: string; allowedActors: string[] }[] = [
  { pathPrefix: '/admin/super', allowedActors: [ActorCode.ACT_01] },
  { pathPrefix: '/admin', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_02] },
  { pathPrefix: '/director', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_03] },
  { pathPrefix: '/registrar', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_04] },
  { pathPrefix: '/admissions', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_05] },
  { pathPrefix: '/hr', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_06] },
  { pathPrefix: '/finance', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_07] },
  { pathPrefix: '/teacher', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_08] },
  { pathPrefix: '/department-head', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_09] },
  { pathPrefix: '/grade-head', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_10] },
  { pathPrefix: '/student', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_11] },
  { pathPrefix: '/parent', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_12] },
  { pathPrefix: '/applicant', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_13] },
  { pathPrefix: '/it-support', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_14] },
  { pathPrefix: '/board', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_15] },
  { pathPrefix: '/auditor', allowedActors: [ActorCode.ACT_01, ActorCode.ACT_16] },
];

const ACTOR_HOME_ROUTES: Record<string, string> = {
  [ActorCode.ACT_01]: '/admin/super',
  [ActorCode.ACT_02]: '/admin',
  [ActorCode.ACT_03]: '/director',
  [ActorCode.ACT_04]: '/registrar',
  [ActorCode.ACT_05]: '/admissions/portal',
  [ActorCode.ACT_06]: '/hr',
  [ActorCode.ACT_07]: '/finance',
  [ActorCode.ACT_08]: '/teacher',
  [ActorCode.ACT_09]: '/department-head',
  [ActorCode.ACT_10]: '/grade-head',
  [ActorCode.ACT_11]: '/student',
  [ActorCode.ACT_12]: '/parent',
  [ActorCode.ACT_13]: '/applicant',
  [ActorCode.ACT_14]: '/it-support',
  [ActorCode.ACT_15]: '/board',
};

export default function AuthenticatedRouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<AuthenticatedUser | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [isAuthResolved, setIsAuthResolved] = useState(false);

  // Load session from client storage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('mafed_user_session');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.actorCode) {
          const initials = (parsed.name || 'User')
            .split(' ')
            .map((n: string) => n[0])
            .join('')
            .toUpperCase()
            .slice(0, 2);

          setCurrentUser({
            id: parsed.id || 'usr-local',
            name: parsed.name || 'Authenticated User',
            email: parsed.email || 'user@mafed.edu.et',
            actorCode: parsed.actorCode,
            roleTitle: parsed.roleTitle || 'Authorized Staff',
            scope: parsed.scope || 'Institutional System',
            avatarInitials: initials,
          });
          setIsAuthResolved(true);
          return;
        }
      }
      // If no valid session, redirect to login
      setIsAuthResolved(true);
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    } catch {
      setIsAuthResolved(true);
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [pathname, router]);

  // Loading skeleton while session is verified (prevents ANY flashing of wrong sidebar or old dashboard content)
  if (!isAuthResolved || !currentUser) {
    return (
      <div className="min-h-screen bg-stitch-surface flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center max-w-sm w-full bg-white p-8 rounded-3xl border border-stitch-border shadow-lg text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-stitch-primary flex items-center justify-center text-stitch-gold font-serif font-black text-2xl shadow-md animate-pulse">
            M
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-800 uppercase tracking-widest font-heading">MAFED ACADEMY</h2>
            <p className="text-xs text-slate-500">Verifying secure workspace session...</p>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
            <div className="bg-stitch-primary h-full w-2/3 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  // Determine if route access is permitted
  const matchedRule = ROUTE_PERMISSIONS.find((rule) =>
    pathname.startsWith(rule.pathPrefix)
  );

  const isAccessDenied =
    matchedRule &&
    currentUser.actorCode !== ActorCode.ACT_01 &&
    currentUser.actorCode !== 'ACT-01' &&
    !matchedRule.allowedActors.includes(currentUser.actorCode);

  const homeRoute = ACTOR_HOME_ROUTES[currentUser.actorCode] || '/dashboard';

  return (
    <>
      <AuthenticatedLayout
        user={currentUser}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenNotifications={() => setNotificationsOpen(true)}
      >
        {isAccessDenied ? (
          <div className="min-h-[60vh] flex items-center justify-center p-4 sm:p-6">
            <Card className="max-w-lg w-full p-8 bg-white border border-red-200/80 rounded-3xl shadow-xl text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-600 border border-red-200 flex items-center justify-center mx-auto shadow-inner">
                <ShieldAlert className="w-8 h-8" />
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-red-600 bg-red-100/60 px-2.5 py-1 rounded-md">
                  Institutional Security Boundary (BR-032)
                </span>
                <h2 className="text-xl sm:text-2xl font-serif font-black text-slate-900 mt-2">
                  Access Restricted Docket
                </h2>
                <p className="text-xs text-slate-600 mt-2">
                  Your signed-in account is categorized as{' '}
                  <span className="font-bold text-slate-900">
                    {currentUser.roleTitle} ({currentUser.actorCode})
                  </span>
                  . This workspace is strictly restricted to designated personnel with appropriate
                  authorization clearance.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-left text-xs text-slate-600 space-y-1">
                <p className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  Boundary of Authority:
                </p>
                <p className="text-[11px] text-slate-500 pl-5">
                  Attempted Route: <code className="text-slate-700 font-mono">{pathname}</code>
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
                <Button
                  onClick={() => router.push(homeRoute)}
                  className="bg-[#0B3A2C] text-white hover:bg-[#0B3A2C]/90 rounded-xl px-5 py-2.5 text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 text-[#D48B38]" />
                  Return to My Workspace ({currentUser.roleTitle})
                </Button>
                <Link
                  href="/login"
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center transition-colors cursor-pointer"
                >
                  Switch Account
                </Link>
              </div>
            </Card>
          </div>
        ) : (
          children
        )}
      </AuthenticatedLayout>

      {/* Global Interactive Command Palette (⌘K) */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* Global Notifications Drawer */}
      <NotificationDrawer
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />
    </>
  );
}
