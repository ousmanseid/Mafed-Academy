import React from 'react';
import { PublicLanguage } from '@/components/layout/language-switch';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PublicLanguage>{children}</PublicLanguage>;
}
