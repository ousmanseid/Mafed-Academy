'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { readable } from '@/lib/display-text';
import type { GuardianWardItem } from '@/lib/use-parent-store';

/** The three facts a parent asks about first. "—" where the school has nothing recorded yet. */
export function childFacts(w: GuardianWardItem): Array<{ label: string; value: string; alert?: boolean }> {
  return [
    { label: w.averageLabel || 'Average', value: !w.academicAccess ? 'Hidden' : w.cumulativeAverage === null ? '—' : `${Number(w.cumulativeAverage).toFixed(1)}%` },
    { label: 'Attendance', value: !w.academicAccess ? 'Hidden' : w.totalSessions > 0 ? `${w.attendancePct.toFixed(1)}%` : '—' },
    { label: 'Fees to pay', value: !w.financialAccess ? 'Hidden' : w.outstandingBalanceEtb > 0 ? `ETB ${w.outstandingBalanceEtb.toLocaleString()}` : 'Nothing', alert: w.financialAccess && w.outstandingBalanceEtb > 0 },
  ];
}

/** One card per child. Choosing a card shows that child's details below. */
export function ChildCards({ wards, selectedCode, onSelect }: { wards: GuardianWardItem[]; selectedCode: string; onSelect: (code: string) => void }) {
  const tr = useT();
  return (
    <div className={cn('grid gap-4', wards.length > 1 && 'md:grid-cols-2')}>
      {wards.map((w) => {
        const selected = w.studentCode === selectedCode;
        return (
          <button
            key={w.linkId || w.studentCode}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(w.studentCode)}
            className={cn('min-w-0 rounded-xl border-2 bg-white p-5 text-left', selected ? 'border-teal-700' : 'border-stitch-border hover:border-teal-300')}
          >
            <span className="flex items-center gap-4">
              <span className={cn('flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-bold', selected ? 'bg-teal-700 text-white' : 'bg-teal-50 text-teal-900')} aria-hidden="true">
                {(w.firstName || w.fullName)[0] || 'S'}{(w.lastName || '')[0] || ''}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-extrabold text-slate-900">{w.fullName}</span>
                <span className="block text-sm text-slate-600">{tr(w.grade)}{w.section ? ` · ${tr(w.section)}` : ''} · {tr(readable(w.relationshipType))}{w.isPrimary ? tr(' · Primary') : ''}</span>
                <span className="block text-xs text-slate-500">{w.studentCode}</span>
              </span>
              {selected && wards.length > 1 && <span className="shrink-0 self-start text-xs font-bold text-teal-800">{tr('Shown below')}</span>}
            </span>
            {w.accessRestricted ? (
              <span className="mt-4 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-900">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />{' '}{tr('{0}: records open after the Registrar verifies the link', [tr(readable(w.verificationStatus))])}
              </span>
            ) : (
              <span className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
                {childFacts(w).map((f) => (
                  <span key={f.label} className="min-w-0">
                    <span className="block text-xs text-slate-500">{tr(f.label)}</span>
                    <span className={cn('mt-0.5 block text-base font-extrabold sm:text-lg', f.alert ? 'text-amber-800' : 'text-slate-900')}>{tr(f.value)}</span>
                  </span>
                ))}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
