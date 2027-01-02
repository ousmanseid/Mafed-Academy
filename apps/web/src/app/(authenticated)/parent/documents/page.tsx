'use client';

import { useState } from 'react';
import { StudentDocuments } from '@/components/student-exit/former-portal';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentDocumentsPage() {
  const { wards } = useParentStore();
  const [chosen, setChosen] = useState('');
  const ward = wards.find((w) => w.studentId === chosen) ?? wards[0];
  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-heading text-2xl font-extrabold text-slate-900">Documents &amp; Transfer</h1>
        {wards.length > 1 && (
          <label className="text-xs font-semibold">Child
            <select value={ward?.studentId} onChange={(e) => setChosen(e.target.value)} className="ml-2 h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal">
              {wards.map((w) => <option key={w.studentId} value={w.studentId}>{w.fullName}</option>)}
            </select>
          </label>
        )}
      </div>
      {ward ? <StudentDocuments key={ward.studentId} ward={ward} payHref="/parent/finance" /> : <p className="text-sm text-slate-600">No child is linked to your account yet.</p>}
    </div>
  );
}
