'use client';

import React from 'react';
import { AdmissionsStoreProvider } from '@/lib/use-admissions-store';

export default function AdmissionsSectionLayout({ children }: { children: React.ReactNode }) {
  return <AdmissionsStoreProvider>{children}</AdmissionsStoreProvider>;
}
