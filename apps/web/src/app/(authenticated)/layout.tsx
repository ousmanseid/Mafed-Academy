import React from 'react';
import { AuthenticatedShell } from '@/components/layout/authenticated-shell';
import { readFirstAnswers } from '@/lib/server/first-answers';

export default async function AuthenticatedGroupLayout({ children }: { children: React.ReactNode }) {
  return <AuthenticatedShell first={await readFirstAnswers()}>{children}</AuthenticatedShell>;
}
