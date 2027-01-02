'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFirstAnswer } from '@/lib/first-answers';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { invalidateClientCache, showThenRefresh } from '@/lib/client-cache';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';

interface StreamChoiceView {
  gradeName: string;
  academicYearName: string;
  streams: Array<{ id: string; name: string }>;
  streamId: string | null;
  byStudent: boolean;
  canChoose: boolean;
}

/** After passing: the student chooses the stream of the next grade; a guardian sees the choice. Hidden otherwise. */
export function StreamChoiceCard({ studentId, onAnswered }: { studentId?: string; onAnswered?: () => void }) {
  const tr = useT();
  const first = useFirstAnswer<any>(`/api/v1/students/me/stream-choice${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`);
  const [choice, setChoice] = useState<StreamChoiceView | null>(first?.data?.choice ?? null);
  const [picked, setPicked] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    await showThenRefresh<any>(
      `/api/v1/students/me/stream-choice${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`,
      (body) => {
        if (mine === seq.current && body?.data) setChoice(body.data.choice ?? null);
      },
      { fresh: true },
    );
  }, [studentId]);
  const answered = useRef(onAnswered);
  answered.current = onAnswered;
  useEffect(() => {
    void load().finally(() => answered.current?.());
  }, [load]);
  useRealtimeSync(['results', 'registrar', 'students', 'parents'], () => void load());

  if (!choice) return null;
  const current = choice.streams.find((s) => s.id === choice.streamId)?.name ?? null;

  if (!choice.canChoose) {
    return (
      <Card className="p-5 bg-white border-stitch-border text-sm text-slate-700">
        <h3 className="font-bold text-slate-900">{tr('Stream for {0}', [choice.gradeName])}</h3>
        <p className="mt-1">
          {current
            ? <><strong>{current}</strong>{' '}{tr('for {0}.', [choice.academicYearName])}</>
            : tr('Not chosen yet. The student chooses it in the student portal.')}
        </p>
      </Card>
    );
  }

  const value = picked || choice.streamId || '';
  const save = async () => {
    setSaving(true);
    setError(null);
    seq.current += 1;
    try {
      const res = await fetch('/api/v1/students/me/stream-choice', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ streamId: value }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Your choice could not be saved.');
      invalidateClientCache('/api/v1/students/me/stream-choice');
      setChoice(body.data.choice ?? null);
      setPicked('');
      toast.success(tr('Your stream is saved.'));
    } catch (err) {
      setError(err instanceof Error ? tr(err.message) : tr('Your choice could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 bg-white border-stitch-border text-sm text-slate-700">
      <fieldset disabled={saving}>
        <legend className="text-base font-bold text-slate-900">{tr('Choose your stream for {0}', [choice.gradeName])}</legend>
        <p className="mt-1">
          {current
            ? <>{choice.byStudent ? tr('You chose') : tr('The Registrar recorded')} <strong>{current}</strong>{' '}{tr('for {0}. You can change it until the Registrar confirms your promotion.', [choice.academicYearName])}</>
            : <>{tr('You passed. Choose what you want to study in {0}. The Registrar cannot confirm your promotion before you choose.', [choice.academicYearName])}</>}
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {choice.streams.map((s) => (
            <label key={s.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 font-semibold text-slate-900 ${value === s.id ? 'border-[#0B1843] bg-slate-50' : 'border-slate-300'}`}>
              <input type="radio" name="stream" value={s.id} checked={value === s.id} onChange={() => setPicked(s.id)} className="h-4 w-4 accent-[#0B1843]" />
              {tr(s.name)}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert" className="mt-2 text-rose-700">{tr(error)}</p>}
      <Button onClick={() => void save()} disabled={saving || !value || (value === choice.streamId && choice.byStudent)} className="mt-3 bg-[#0B1843] text-white text-sm">
        {saving ? tr('Saving…') : tr('Save my choice')}
      </Button>
    </Card>
  );
}
