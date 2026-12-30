'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, CircleX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dayText, recordsApi } from '@/components/student-records/api';
import { yearLabel } from '@/lib/display-text';

interface Answer {
  valid: boolean;
  message?: string;
  documentNumber?: string;
  documentType?: string;
  issuedAt?: string;
  studentName?: string;
  studentCode?: string;
  issuedByName?: string | null;
  years?: Array<{ grade: string; academicYear: string; average: number | null }>;
}

/** Anyone who receives a transcript or certificate can check it here, by QR code or by typing its code. */
export default function VerifyDocumentPage({ params }: { params: { code: string } }) {
  const [code, setCode] = useState(() => decodeURIComponent(params.code));
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading');

  const check = useCallback(async (value: string) => {
    const clean = value.trim().toUpperCase();
    setState('loading');
    if (!/^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/.test(clean)) {
      setAnswer({ valid: false, message: 'The code has four groups of five characters, such as ABCDE-FGHJK-LMNPQ-RSTUV.' });
      return setState('done');
    }
    try {
      setAnswer(await recordsApi<Answer>(`/api/v1/official-documents/verify/${clean}`));
      setState('done');
    } catch {
      setState('error');
    }
  }, []);
  useEffect(() => void check(decodeURIComponent(params.code)), [params.code, check]);

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-12">
      <h1 className="text-center font-heading text-2xl font-extrabold text-slate-900">Check a Mafed Academy document</h1>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void check(code); }}>
        <label className="flex-1 text-sm font-semibold text-slate-800">
          Verification code
          <Input value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        <Button type="submit" disabled={state === 'loading'}>Check</Button>
      </form>
      <div aria-live="polite">
        {state === 'loading' && <p className="text-center text-sm text-slate-600">Checking…</p>}
        {state === 'error' && <p className="text-center text-sm text-rose-800">The document could not be checked now. Try again later.</p>}
        {state === 'done' && answer && (
          <section className={`space-y-4 rounded-2xl border-2 bg-white p-6 ${answer.valid ? 'border-emerald-600' : 'border-rose-600'}`}>
            <h2 className={`flex items-center gap-2 text-lg font-bold ${answer.valid ? 'text-emerald-800' : 'text-rose-800'}`}>
              {answer.valid ? <BadgeCheck className="h-6 w-6" /> : <CircleX className="h-6 w-6" />}
              {answer.valid ? 'Issued by Mafed Academy' : 'Not a valid document'}
            </h2>
            {answer.message && <p className="text-sm text-slate-800">{answer.message}</p>}
            {answer.documentNumber && (
              <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
                {([
                  ['Document', answer.documentType],
                  ['Number', answer.documentNumber],
                  ['Student', answer.studentName],
                  ['Student ID', answer.studentCode],
                  ['Issued', dayText(answer.issuedAt)],
                  ['Approved by', answer.issuedByName],
                ] as const).map(([k, val]) => val && <React.Fragment key={k}><dt className="text-slate-600">{k}</dt><dd className="font-semibold text-slate-900">{val}</dd></React.Fragment>)}
              </dl>
            )}
            {answer.years && answer.years.length > 0 && (
              <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
              <table className="register-table">
                <thead><tr><th>Grade</th><th>Academic year</th></tr></thead>
                <tbody>{answer.years.map((y) => <tr key={y.grade + y.academicYear}><th scope="row">{y.grade}</th><td>{yearLabel(y.academicYear)}</td></tr>)}</tbody>
              </table>
              </div>
            )}
            {answer.valid && <p className="text-xs text-slate-600">Compare these details with the paper you were given.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
