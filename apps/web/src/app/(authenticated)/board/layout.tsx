'use client';

import React from 'react';
import { BoardStoreProvider } from '@/lib/use-board-store';

export default function BoardSectionLayout({ children }: { children: React.ReactNode }) {
  return <BoardStoreProvider>{children}</BoardStoreProvider>;
}
