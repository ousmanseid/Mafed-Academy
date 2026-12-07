'use client';

import React from 'react';
import { HrStoreProvider } from '@/lib/use-hr-store';

// Keeps one Hr store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function HrSectionLayout({ children }: { children: React.ReactNode }) {
  return <HrStoreProvider>{children}</HrStoreProvider>;
}
