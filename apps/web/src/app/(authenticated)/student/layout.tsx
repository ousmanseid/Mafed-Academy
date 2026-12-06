'use client';

import React from 'react';
import { StudentStoreProvider } from '@/lib/use-student-store';

// Keeps one Student store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function StudentSectionLayout({ children }: { children: React.ReactNode }) {
  return <StudentStoreProvider>{children}</StudentStoreProvider>;
}
