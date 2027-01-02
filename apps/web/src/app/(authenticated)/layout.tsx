import React from 'react';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import './night.css';
import { cookies } from 'next/headers';
import { LANGUAGE_COOKIE } from '@/lib/language-cookie';
import { asLanguage } from '@/lib/languages';
import { readFirstAnswers } from '@/lib/server/first-answers';
import { readWords } from '@/lib/server/words';

export default async function AuthenticatedGroupLayout({ children }: { children: React.ReactNode }) {
  const language = asLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);
  const [first, words] = await Promise.all([readFirstAnswers(), readWords(language)]);
  return <AuthenticatedShell first={first} language={language} words={words}>{children}</AuthenticatedShell>;
}
