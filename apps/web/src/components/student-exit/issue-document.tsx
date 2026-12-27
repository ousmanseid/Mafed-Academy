'use client';

import React, { useEffect, useState } from 'react';
import { VerifyDocument } from '@/components/student-records/document-review';
import { errorText, recordsApi } from '@/components/student-records/api';
import { ExitDialog } from './shared';

export type IssueTarget = { title: string; requestId: string } | { title: string; studentId?: string; transferRequestId?: string; docType: 'Transcript' | 'GraduationCertificate' | 'TransferTranscript' };

/** Registrar: opens the request of a document, shows what it will contain, and issues it. */
export function IssueDocumentDialog({ target, onClose, onDone }: { target: IssueTarget; onClose: () => void; onDone: () => void }) {
  const [requestId, setRequestId] = useState('requestId' in target ? target.requestId : null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if ('requestId' in target) return;
    let live = true;
    const { title: _title, ...body } = target;
    recordsApi<{ requestId: string }>('/api/v1/official-documents/requests', body).then((r) => live && setRequestId(r.requestId), (e) => live && setError(errorText(e)));
    return () => { live = false; };
  }, [target]);
  return (
    <ExitDialog title={target.title} wide onClose={onClose}>
      {error ? <p role="alert" className="text-rose-700">{error}</p> : requestId ? <VerifyDocument requestId={requestId} onDone={onDone} /> : <p role="status" className="text-slate-500">Preparing the document…</p>}
    </ExitDialog>
  );
}
