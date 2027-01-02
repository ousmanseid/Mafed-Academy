'use client';

import { useT } from '@/lib/i18n';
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
  const tr = useT();
  const [type, setType] = useState<(typeof TYPES)[number][0]>('');
  const list = useExitList<Doc>('documents', { type });
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<IssueTarget | null>(null);

  const withdraw = async (d: Doc, how: 'reissue' | 'revoke') => {
    const reason = await promptDialog({
      title: how === 'reissue' ? tr('Correct and reissue {0}?', [d.documentNumber]) : tr('Revoke {0}?', [d.documentNumber]),
      message: how === 'reissue' ? tr('The current document is revoked and stays on file. You then check and issue the new one. There is no new fee.') : tr('Anyone who checks the document will see that it was revoked. This cannot be undone.'),
      label: tr('Reason'), required: true, minLength: 5, confirmLabel: how === 'reissue' ? tr('Revoke and continue') : tr('Revoke'), tone: 'danger',
    });
    if (reason === null) return;
    setBusy(true);
    try {
      const r = await recordsApi<{ requestId: string | null }>(`/api/v1/official-documents/${d.id}/${how}`, { reason });
      toast.success(tr('{0} revoked.', [d.documentNumber]));
      if (r.requestId) setIssue({ title: `${d.docTypeLabel}: ${d.studentName}`, requestId: r.requestId });
    } catch (err) {
      toast.error(tr(errorText(err)));
    } finally {
      setBusy(false);
      void list.load();
    }
  };

  return (
    <div className="space-y-3">
      <Tabs label={tr('Document type')} tabs={TYPES} value={type} onChange={setType} />
      <ListTable list={list} searchLabel={tr('Search by name, student ID or document number')} empty={tr('No documents have been issued yet.')} head={['Student', 'Document', 'Issued', 'Status', '']}>
        {(d) => (
          <tr key={d.id} className="align-top">
            <td className="px-2 py-2"><Who name={d.studentName} code={d.studentCode} /></td>
            <td className="px-2 py-2">{tr(d.docTypeLabel)}<span className="block font-mono text-[11px] text-slate-500">{d.documentNumber}</span></td>
            <td className="px-2 py-2">{tr(dayText(d.issuedAt))}{d.issuedByName && <span className="block text-slate-500">{tr('by {0}', [d.issuedByName])}</span>}</td>
            <td className="px-2 py-2">{d.status === 'Valid' ? <Chip tone="good">{tr('Valid')}</Chip> : <><Chip tone="bad">{tr('Revoked')}</Chip><span className="mt-1 block text-slate-600">{d.revokedReason}</span></>}</td>
            <td className="px-2 py-2">
              {d.status === 'Valid' && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <a className="font-semibold text-[#0B1843] underline" href={pdfUrl(d.id)} target="_blank" rel="noopener">{tr('Open PDF')}</a>
                  {!readOnly && <Button size="sm" variant="outline" disabled={busy} onClick={() => void withdraw(d, 'reissue')}>{tr('Correct and reissue')}</Button>}
                  {!readOnly && <Button size="sm" variant="outline" disabled={busy} onClick={() => void withdraw(d, 'revoke')}>{tr('Revoke')}</Button>}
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
