'use client';

import React from 'react';
import { FinanceStoreProvider } from '@/lib/use-finance-store';

export default function FinanceSectionLayout({ children }: { children: React.ReactNode }) {
  return <FinanceStoreProvider>{children}</FinanceStoreProvider>;
}
