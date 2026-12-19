'use client';

import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/toast';

export type AssessmentCategory = 'test' | 'assignment' | 'final';

const LABEL: Record<AssessmentCategory, string> = { test: 'Test', assignment: 'Assignment', final: 'Final Examination' };
const ORDER: AssessmentCategory[] = ['test', 'assignment', 'final'];

/** The same shares the API applies: Final 60 with others (who share 40), otherwise the assessments share 100. */
export function assessmentShares(active: AssessmentCategory[]) {
  const hasFinal = active.includes('final');
  const others = active.filter((c) => c !== 'final').length;
  if (hasFinal && others === 0) return { finalMax: 100, sharedMax: 0 };
  if (hasFinal) return { finalMax: 60, sharedMax: 40 };
  return { finalMax: 0, sharedMax: 100 };
}

export function describeAssessments(active: AssessmentCategory[]) {
  const { finalMax, sharedMax } = assessmentShares(active);
  const others = active.filter((c) => c !== 'final').map((c) => LABEL[c]);
  if (active.includes('final') && others.length === 0) return 'Final Examination out of 100.';
  if (active.includes('final')) return `${others.join(' + ')} share ${sharedMax} marks; Final Examination out of ${finalMax}.`;
  return others.length === 1 ? `${others[0]} out of 100.` : `${others.join(' + ')} share 100 marks (no final examination).`;
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    throw new Error(json?.error?.message || json?.message || `Request failed (${res.status})`);
  }
  return json?.data ?? json;
}

/** Choose which assessments the examination uses; teachers then enter marks only for these. */
export function AssessmentSetEditor({
  examId,
  status,
  assessments,
  onChanged,
}: {
  examId: string;
  status: string;
  assessments: AssessmentCategory[];
  onChanged: () => void;
}) {
  const [chosen, setChosen] = useState<AssessmentCategory[]>(assessments);
  const [busy, setBusy] = useState(false);
  useEffect(() => setChosen(assessments), [assessments, examId]);
  const editable = status === 'Draft' || status === 'Active';
  const changed = chosen.join(',') !== assessments.join(',');

  const save = async () => {
    setBusy(true);
    try {
      const res = await send(`/api/v1/registrar/examinations/${examId}/assessments`, 'PATCH', { assessments: chosen });
      toast.success('Assessments updated', {
        description: `${describeAssessments(chosen)}${res?.componentsRemoved ? ` ${res.componentsRemoved} unused component(s) removed.` : ''}`,
      });
      onChanged();
    } catch (err) {
      toast.error('Assessments not changed', { description: (err as Error).message });
      setChosen(assessments);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-slate-900">Assessments used in this examination</span>
        {editable && changed && (
          <Button type="button" size="sm" disabled={busy || chosen.length === 0} onClick={() => void save()} className="bg-[#0B1843] text-white text-[11px] font-bold">
            <Save className="w-3 h-3 mr-1" /> Save assessments
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        {ORDER.map((c) => (
          <label key={c} className={`inline-flex items-center gap-1.5 ${editable ? 'cursor-pointer' : 'opacity-70'}`}>
            <input
              type="checkbox"
              disabled={!editable || busy}
              checked={chosen.includes(c)}
              onChange={(e) =>
                setChosen((prev) => ORDER.filter((o) => (o === c ? e.target.checked : prev.includes(o))))
              }
            />
            <span className="font-semibold">{LABEL[c]}</span>
          </label>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">
        {chosen.length === 0 ? 'Choose at least one assessment.' : describeAssessments(chosen)} Teachers enter marks only for these.
        {editable ? ' Changing is possible until marks are recorded.' : ''}
      </p>
    </div>
  );
}
