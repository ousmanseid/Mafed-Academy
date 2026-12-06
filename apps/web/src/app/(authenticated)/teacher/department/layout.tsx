'use client';

import React from 'react';
import { DeptHeadStoreProvider } from '@/lib/use-depthead-store';

// Keeps one DeptHead store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function DeptHeadSectionLayout({ children }: { children: React.ReactNode }) {
  return <DeptHeadStoreProvider>{children}</DeptHeadStoreProvider>;
}
