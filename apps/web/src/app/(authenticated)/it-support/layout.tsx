'use client';

import React from 'react';
import { ItSupportStoreProvider } from '@/lib/use-itsupport-store';

// Keeps one ItSupport store for the whole section, so moving between its pages does not reload every
// dashboard section (see lib/shared-role-store.tsx).
export default function ItSupportSectionLayout({ children }: { children: React.ReactNode }) {
  return <ItSupportStoreProvider>{children}</ItSupportStoreProvider>;
}
