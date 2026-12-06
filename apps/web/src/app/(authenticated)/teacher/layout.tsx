'use client';

import React from 'react';
import { TeacherStoreProvider } from '@/lib/use-teacher-store';

// Keeps one Teacher store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function TeacherSectionLayout({ children }: { children: React.ReactNode }) {
  return <TeacherStoreProvider>{children}</TeacherStoreProvider>;
}
