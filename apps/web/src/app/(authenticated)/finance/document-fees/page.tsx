'use client';

import { ActorCode } from '@mafed/shared';
import { useAuthenticatedUser } from '@/components/layout/authenticated-user-context';
import { DocumentFeesPanel } from '@/components/student-exit/document-fees-panel';

export default function DocumentFeesPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <h1 className="font-heading text-2xl font-extrabold text-slate-900">Document Fees</h1>
      <p className="text-sm text-slate-600">Transfer transcripts only. Open an invoice to record a bank or cash payment.</p>
      <DocumentFeesPanel canRecord={useAuthenticatedUser()?.actorCode === ActorCode.ACT_07} />
    </div>
  );
}
