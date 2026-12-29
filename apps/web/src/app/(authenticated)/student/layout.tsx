'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthenticatedUser } from '@/components/layout/authenticated-user-context';
import { FormerPortal } from '@/components/student-exit/former-portal';
import { LEFT } from '@/components/student-exit/shared';
import { StudentStoreProvider } from '@/lib/use-student-store';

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
