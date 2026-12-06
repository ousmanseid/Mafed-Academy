'use client';

import React from 'react';
import { SuperAdminStoreProvider } from '@/lib/use-superadmin-store';

export default function SuperAdminSectionLayout({ children }: { children: React.ReactNode }) {
  return <SuperAdminStoreProvider>{children}</SuperAdminStoreProvider>;
}
