'use client';

import React, { useState } from 'react';
import { PublicHeader } from '../../components/layout/public-header';
import { PublicFooter } from '../../components/layout/public-footer';

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [lang, setLang] = useState<'en' | 'am'>('en');

  return (
    <div className="min-h-screen flex flex-col justify-between" lang={lang}>
      <PublicHeader currentLang={lang} onLanguageChange={setLang} />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
