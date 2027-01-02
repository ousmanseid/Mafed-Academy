'use client';

import { useT } from '@/lib/i18n';
import Link from '@/components/ui/link';
import React from 'react';
import { Award, FileText, Receipt } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { AcademicDocumentRequests } from '@/app/(authenticated)/student/requests/academic-document-requests';
import { dayText } from '@/components/student-records/api';
import { EXIT_API, LEFT_LABEL, money, useExitRead } from './shared';
import { DocumentLinks, LeavingFacts, type ExitRecord } from './student-history';
import { TransferRequests } from './transfer-requests';

export const useExitRecord = (studentId?: string) => useExitRead<ExitRecord>(`${EXIT_API}/record${studentId ? `?studentId=${studentId}` : ''}`, ['students', 'registrar']);

/** Home of a graduate or former student. Results are loaded only on their own page. */
export function FormerPortal() {
  const tr = useT();
  const { data: r, error, load } = useExitRecord();
  if (error) return <p role="alert" className="text-sm text-rose-700">{tr(error)} <button type="button" className="underline" onClick={() => void load()}>{tr('Retry')}</button></p>;
  if (!r) return <p role="status" className="py-12 text-center text-sm text-slate-500">{tr('Loading your records…')}</p>;
  const graduate = r.status === 'Graduated';
  const contact = ([['Phone', r.contact.phone], ['Email', r.contact.email], ['Date of birth', r.contact.dateOfBirth ? dayText(r.contact.dateOfBirth) : null], ['Guardian', r.guardians.map((g) => `${g.name}${g.relationship ? ` (${g.relationship.toLowerCase()})` : ''}`).join(', ')]] as const).filter(([, v]) => v);
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12" data-testid="former-portal">
      <header className="rounded-2xl bg-[#0B1843] p-6 text-white">
        <p className="text-sm text-white/80">{graduate ? tr('Graduate Portal') : tr('Former Student Portal')}</p>
        <h1 className="font-heading text-2xl font-extrabold !text-white">{r.studentName}</h1>
        <p className="mt-1 text-sm text-white/90">{graduate ? tr('Congratulations on completing {0} at Mafed Academy.', [r.lastGrade ?? tr('Grade 12')]) : tr('{0}. Your records at Mafed Academy stay available here.', [tr(LEFT_LABEL[r.status]) ?? tr('Left the school')])}</p>
      </header>
      <Card className="border-stitch-border bg-white p-5"><LeavingFacts r={r} /></Card>
      <nav aria-label={tr('Your records')} className="grid gap-3 sm:grid-cols-3">
        {([['/student/results', Award, 'Academic history', `${r.attended.length} ${r.attended.length === 1 ? 'year' : 'years'} at Mafed`], ['/student/documents', FileText, 'Documents', `${r.documents.filter((d) => d.status === 'Valid').length} available`], ['/student/finance', Receipt, 'Payments and receipts', r.outstandingEtb > 0 ? `${money(r.outstandingEtb)} open` : 'Nothing to pay']] as const).map(([href, Icon, title, note]) => (
          <Link key={href} href={href} className="flex items-center gap-3 rounded-xl border border-stitch-border bg-white p-4 hover:border-[#0B1843]"><Icon className="h-5 w-5 text-[#0B1843]" /><span><span className="block text-sm font-bold text-slate-900">{tr(title)}</span><span className="text-xs text-slate-600">{tr(note)}</span></span></Link>
        ))}
      </nav>
      <Card className="space-y-2 border-stitch-border bg-white p-5"><h2 className="text-sm font-bold text-slate-900">{tr('Available documents')}</h2><DocumentLinks documents={r.documents} /></Card>
      {contact.length > 0 && (
        <Card className="space-y-3 border-stitch-border bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">{tr('Your information')}</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">{contact.map(([k, v]) => <div key={k}><dt className="text-xs text-slate-600">{tr(k)}</dt><dd className="font-semibold text-slate-900">{v}</dd></div>)}</dl>
        </Card>
      )}
    </div>
  );
}

/** Issued documents, transfer requests and document requests of one student. Guardians pass the child. */
export function StudentDocuments({ ward, payHref }: { ward?: { studentId: string; fullName: string }; payHref: string }) {
  const tr = useT();
  const { data: r, error, load } = useExitRecord(ward?.studentId);
  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-sm text-rose-700">{tr(error)} <button type="button" className="underline" onClick={() => void load()}>{tr('Retry')}</button></p>}
      {ward && r?.left && <Card className="border-stitch-border bg-white p-5"><LeavingFacts r={r} /></Card>}
      <Card className="space-y-2 border-stitch-border bg-white p-5"><h2 className="text-sm font-bold text-slate-900">{tr('Official documents')}</h2>{r ? <DocumentLinks documents={r.documents} /> : !error && <p role="status" className="text-xs text-slate-500">{tr('Loading…')}</p>}</Card>
      {r && <TransferRequests studentId={ward?.studentId} left={r.left} payHref={payHref} />}
      <AcademicDocumentRequests wards={ward ? [ward] : undefined} />
    </div>
  );
}
