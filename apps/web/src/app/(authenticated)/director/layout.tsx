'use client';

import React from 'react';
import { DirectorStoreProvider } from '@/lib/use-director-store';

// Keeps one Director store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function DirectorSectionLayout({ children }: { children: React.ReactNode }) {
  return <DirectorStoreProvider>{children}</DirectorStoreProvider>;
}
