import React from 'react';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import './night.css';
import { cookies } from 'next/headers';
import { LANGUAGE_COOKIE } from '@/lib/language-cookie';
import { am } from '@/lib/languages/am';
import { readFirstAnswers } from '@/lib/server/first-answers';

export default async function AuthenticatedGroupLayout({ children }: { children: React.ReactNode }) {
  const amharic = (await cookies()).get(LANGUAGE_COOKIE)?.value === 'am';
  return <AuthenticatedShell first={await readFirstAnswers()} words={amharic ? am : null}>{children}</AuthenticatedShell>;
}
