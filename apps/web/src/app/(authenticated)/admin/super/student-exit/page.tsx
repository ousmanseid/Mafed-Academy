'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { errorText, recordsApi } from '@/components/student-records/api';
import { EXIT_API, useExitRead } from '@/components/student-exit/shared';
import { toast } from '@/lib/toast';

type Policy = 'Optional' | 'Required';
const CHOICES: Array<[Policy, string, string]> = [
  ['Optional', 'The Registrar approves', 'The Registrar finalizes graduations, transfers and withdrawals and issues official documents. The Director can still decide a case that waits.'],
  ['Required', 'The Director approves', 'The Registrar checks each case and document. It takes effect only after the Director approves.'],
];

export default function StudentExitRulesPage() {
  const { data, error, load } = useExitRead<{ directorApproval: Policy }>(`${EXIT_API}/settings`);
  const [picked, setPicked] = useState<Policy | null>(null);
  const [saving, setSaving] = useState(false);
  const value = picked ?? data?.directorApproval;
  const save = async () => {
    setSaving(true);
    try {
      await recordsApi(`${EXIT_API}/settings`, { directorApproval: value });
      toast.success('Approval rule saved.');
      setPicked(null);
      await load();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-12">
      <h1 className="font-heading text-2xl font-extrabold text-slate-900">Graduation and Transfer Approval</h1>
      <Card className="space-y-4 border-stitch-border bg-white p-5">
        {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
        <fieldset disabled={!data || saving} className="space-y-3">
          <legend className="mb-2 text-sm font-bold text-slate-900">Who gives the final approval?</legend>
          {CHOICES.map(([k, title, note]) => (
            <label key={k} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm">
              <input type="radio" name="approval" className="mt-1" checked={value === k} onChange={() => setPicked(k)} />
              <span><strong className="text-slate-900">{title}</strong><span className="block text-xs text-slate-600">{note}</span></span>
            </label>
          ))}
        </fieldset>
        <Button size="sm" disabled={!data || saving || value === data.directorApproval} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</Button>
      </Card>
    </div>
  );
}
