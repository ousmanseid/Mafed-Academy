'use client';

import React from 'react';
import { RegistrarStoreProvider } from '@/lib/use-registrar-store';

export default function RegistrarSectionLayout({ children }: { children: React.ReactNode }) {
  return <RegistrarStoreProvider>{children}</RegistrarStoreProvider>;
}
