'use client';

import React from 'react';
import { AdminStoreProvider } from '@/lib/use-admin-store';

export default function AdminSectionLayout({ children }: { children: React.ReactNode }) {
  return <AdminStoreProvider>{children}</AdminStoreProvider>;
}
