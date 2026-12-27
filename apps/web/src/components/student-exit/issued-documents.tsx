'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { promptDialog } from '@/components/ui/confirm-dialog';
import { dayText, errorText, pdfUrl, recordsApi } from '@/components/student-records/api';
import { toast } from '@/lib/toast';
import { IssueDocumentDialog, type IssueTarget } from './issue-document';
import { Chip, ListTable, Tabs, useExitList, Who } from './shared';

interface Doc { id: string; documentNumber: string; docType: string; docTypeLabel: string; status: 'Valid' | 'Revoked'; issuedAt: string; issuedByName: string | null; revokedReason: string | null; studentName: string; studentCode: string }
const TYPES = [['', 'All'], ['TransferTranscript', 'Transfer transcripts'], ['Transcript', 'Final transcripts'], ['GraduationCertificate', 'Certificates']] as const;

/** Every issued document. A correction revokes the old one, which stays listed, and opens its replacement. */
export function IssuedDocuments({ readOnly }: { readOnly?: boolean }) {
  const [type, setType] = useState<(typeof TYPES)[number][0]>('');
  const list = useExitList<Doc>('documents', { type });
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<IssueTarget | null>(null);

  const withdraw = async (d: Doc, how: 'reissue' | 'revoke') => {
    const reason = await promptDialog({
      title: how === 'reissue' ? `Correct and reissue ${d.documentNumber}?` : `Revoke ${d.documentNumber}?`,
      message: how === 'reissue' ? 'The current document is revoked and stays on file. You then check and issue the new one. There is no new fee.' : 'Anyone who checks the document will see that it was revoked. This cannot be undone.',
      label: 'Reason', required: true, minLength: 5, confirmLabel: how === 'reissue' ? 'Revoke and continue' : 'Revoke', tone: 'danger',
    });
    if (reason === null) return;
    setBusy(true);
    try {
      const r = await recordsApi<{ requestId: string | null }>(`/api/v1/official-documents/${d.id}/${how}`, { reason });
      toast.success(`${d.documentNumber} revoked.`);
      if (r.requestId) setIssue({ title: `${d.docTypeLabel}: ${d.studentName}`, requestId: r.requestId });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
      void list.load();
    }
  };

  return (
    <div className="space-y-3">
      <Tabs label="Document type" tabs={TYPES} value={type} onChange={setType} />
      <ListTable list={list} searchLabel="Search by name, student ID or document number" empty="No documents have been issued yet." head={['Student', 'Document', 'Issued', 'Status', '']}>
        {(d) => (
          <tr key={d.id} className="align-top">
            <td className="px-2 py-2"><Who name={d.studentName} code={d.studentCode} /></td>
            <td className="px-2 py-2">{d.docTypeLabel}<span className="block font-mono text-[11px] text-slate-500">{d.documentNumber}</span></td>
            <td className="px-2 py-2">{dayText(d.issuedAt)}{d.issuedByName && <span className="block text-slate-500">by {d.issuedByName}</span>}</td>
            <td className="px-2 py-2">{d.status === 'Valid' ? <Chip tone="good">Valid</Chip> : <><Chip tone="bad">Revoked</Chip><span className="mt-1 block text-slate-600">{d.revokedReason}</span></>}</td>
            <td className="px-2 py-2">
              {d.status === 'Valid' && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <a className="font-semibold text-[#0B1843] underline" href={pdfUrl(d.id)} target="_blank" rel="noopener">Open PDF</a>
                  {!readOnly && <Button size="sm" variant="outline" disabled={busy} onClick={() => void withdraw(d, 'reissue')}>Correct and reissue</Button>}
                  {!readOnly && <Button size="sm" variant="outline" disabled={busy} onClick={() => void withdraw(d, 'revoke')}>Revoke</Button>}
                </div>
              )}
            </td>
          </tr>
        )}
      </ListTable>
      {issue && <IssueDocumentDialog target={issue} onClose={() => setIssue(null)} onDone={() => { setIssue(null); void list.load(); }} />}
    </div>
  );
}
