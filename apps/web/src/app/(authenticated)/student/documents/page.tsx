'use client';

import { useT } from '@/lib/i18n';
import { StudentDocuments } from '@/components/student-exit/former-portal';

export default function StudentDocumentsPage() {
  const tr = useT();
  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <h1 className="font-heading text-2xl font-extrabold text-slate-900">{tr('My documents')}</h1>
      <StudentDocuments payHref="/student/finance" />
    </div>
  );
}
