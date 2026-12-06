'use client';

import React from 'react';
import { ParentStoreProvider } from '@/lib/use-parent-store';

// Keeps one Parent store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function ParentSectionLayout({ children }: { children: React.ReactNode }) {
  return <ParentStoreProvider>{children}</ParentStoreProvider>;
}
