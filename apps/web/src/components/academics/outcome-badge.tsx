import React from 'react';

export type ResultOutcome = 'Pass' | 'Fail' | 'Pending';

const STYLE: Record<ResultOutcome, string> = {
  Pass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Fail: 'bg-rose-50 text-rose-800 border-rose-200',
  Pending: 'bg-slate-50 text-slate-600 border-slate-200',
};

/** Pass, Fail or Pending, always from the annual decision made on published results. */
export function OutcomeBadge({ outcome }: { outcome: ResultOutcome }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STYLE[outcome] ?? STYLE.Pending}`}
      title={outcome === 'Pending' ? 'Not all results of the year are published yet' : undefined}
    >
      {outcome}
    </span>
  );
}

const PROMOTION: Record<string, string> = {
  EligibleForPromotion: 'Can be promoted',
  EligibleForRepeating: 'To repeat the grade',
  EligibleForGraduation: 'Can graduate',
  Promoted: 'Promoted',
  Repeating: 'Repeating',
  Graduated: 'Graduated',
};

export const promotionLabel = (status: string | null | undefined) => PROMOTION[status ?? ''] ?? 'Not decided';
