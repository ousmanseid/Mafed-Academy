'use client';

import React from 'react';
import { GradeHeadStoreProvider } from '@/lib/use-gradehead-store';

// Keeps one GradeHead store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function GradeHeadSectionLayout({ children }: { children: React.ReactNode }) {
  return <GradeHeadStoreProvider>{children}</GradeHeadStoreProvider>;
}
