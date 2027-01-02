'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { dayText, pdfUrl } from '@/components/student-records/api';
import { yearLabel } from '@/lib/display-text';
import { Chip, EXIT_API, ExitDialog, LEFT_LABEL, money, useExitRead } from './shared';

export interface ExitRecord {
  studentId: string; studentCode: string; studentName: string; status: string; left: boolean;
  lastGrade: string | null; academicYear: string | null; leftOn: string | null; approvedAt: string | null; approvedByName: string | null; destinationSchool: string | null;
  attended: Array<{ enrollmentId: string; grade: string | null; academicYear: string | null; status: string }>;
  documents: Array<{ id: string; documentNumber: string; docType: string; docTypeLabel: string; status: 'Valid' | 'Revoked'; issuedAt: string }>;
  outstandingEtb: number;
  contact: { phone: string | null; email: string | null; dateOfBirth: string | null; gender: string | null };
  guardians: Array<{ name: string; relationship: string | null; isPrimary: boolean }>;
}

/** How and when the student left. */
export function LeavingFacts({ r }: { r: ExitRecord }) {
  const tr = useT();
  const facts: Array<[string, React.ReactNode]> = [
    ['Status', <Chip key="s" tone={r.status === 'Graduated' ? 'good' : 'plain'}>{tr(LEFT_LABEL[r.status]) ?? tr('Studying')}</Chip>],
    ['Student ID', <span key="c" className="font-mono">{r.studentCode}</span>],
    ['Last grade', [r.lastGrade, yearLabel(r.academicYear ?? '')].filter(Boolean).join(', ')],
    [r.status === 'Graduated' ? 'Graduation date' : 'Leaving date', r.left ? dayText(r.leftOn) : null],
    ['New school', r.destinationSchool],
    ['Approved by', r.approvedByName ? `${r.approvedByName}, ${dayText(r.approvedAt)}` : null],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-600">{tr(k)}</dt><dd className="font-semibold text-slate-900">{v}</dd></div>)}
    </dl>
  );
}

export function DocumentLinks({ documents }: { documents: ExitRecord['documents'] }) {
  const tr = useT();
  if (documents.length === 0) return <p className="text-xs text-slate-600">{tr('No official documents have been issued yet.')}</p>;
  return (
    <ul className="divide-y divide-slate-100 text-xs">
      {documents.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span><strong className="text-slate-900">{tr(d.docTypeLabel)}</strong> <span className="font-mono text-[11px] text-slate-500">{d.documentNumber}</span><span className="block text-slate-600">{tr('Issued {0}', [tr(dayText(d.issuedAt))])}</span></span>
          {d.status === 'Valid' ? <a href={pdfUrl(d.id, true)} className="font-semibold text-[#0B1843] underline">{tr('Download PDF')}</a> : <Chip tone="plain">{tr('Replaced or revoked')}</Chip>}
        </li>
      ))}
    </ul>
  );
}

/** The offices' view of one student: how they left, documents, and all results. Read only when opened. */
export function StudentHistoryDialog({ studentId, name, onClose, children }: { studentId: string; name: string; onClose: () => void; children?: React.ReactNode }) {
  const tr = useT();
  const { data, error } = useExitRead<ExitRecord>(`${EXIT_API}/record?studentId=${studentId}`);
  return (
    <ExitDialog title={name} wide onClose={onClose}>
      {error && <p role="alert" className="text-rose-700">{tr(error)}</p>}
      {!data && !error && <p role="status" className="text-slate-500">{tr('Loading…')}</p>}
      {data && (
        <>
          <LeavingFacts r={data} />
          {data.outstandingEtb > 0 && <p className="text-amber-900">{tr('Open school fees: {0}', [money(data.outstandingEtb)])}</p>}
          <section><h3 className="mb-1 text-sm font-bold text-slate-900">{tr('Official documents')}</h3><DocumentLinks documents={data.documents} /></section>
        </>
      )}
      {children}
      <StudentAcademicRecordsPanel studentId={studentId} />
    </ExitDialog>
  );
}
