'use client';

import React, { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthenticatedUser } from '@/components/layout/authenticated-user-context';
import { LEFT } from '@/components/student-exit/shared';
import { StudentStoreProvider } from '@/lib/use-student-store';

// Only graduates and former students download their portal.
const FormerPortal = dynamic(() => import('@/components/student-exit/former-portal').then((m) => m.FormerPortal), {
  loading: () => <div className="min-h-[70vh]" role="status" aria-label="Loading your portal" />,
});

/** Pages a graduate or former student keeps. The others are about current classes. */
const FORMER_PAGES = ['/student/results', '/student/documents', '/student/finance', '/student/notifications', '/student/requests', '/student/profile'];

// Keeps one Student store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function StudentSectionLayout({ children }: { children: React.ReactNode }) {
  const left = LEFT.includes(useAuthenticatedUser()?.studentStatus ?? '');
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const blocked = left && pathname !== '/student' && !FORMER_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  useEffect(() => {
    if (blocked) router.replace('/student');
  }, [blocked, router]);
  if (left && (blocked || pathname === '/student')) return <FormerPortal />;
  return <StudentStoreProvider>{children}</StudentStoreProvider>;
}
