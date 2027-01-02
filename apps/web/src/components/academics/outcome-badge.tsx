'use client';

import { useT } from '@/lib/i18n';
import React from 'react';

export type ResultOutcome = 'Pass' | 'Fail' | 'Pending';

const STYLE: Record<ResultOutcome, string> = {
  Pass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Fail: 'bg-rose-50 text-rose-800 border-rose-200',
  Pending: 'bg-slate-50 text-slate-600 border-slate-200',
};

const badge = (outcome: ResultOutcome) => `inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STYLE[outcome] ?? STYLE.Pending}`;

/** The result of one subject. */
export function OutcomeBadge({ outcome }: { outcome: ResultOutcome }) {
  const tr = useT();
  return (
    <span className={badge(outcome)} title={outcome === 'Pending' ? tr('Not all results of the year are published yet') : undefined}>
      {outcome}
    </span>
  );
}

/** What the school requires for promotion, in the words shown everywhere. */
export const PROMOTION_RULE = 'Mathematics annual average above 50 and overall annual average above 50';

/**
 * The academic decision, separate from the approval that follows it. Grade 12 has no next grade, so a student who
 * meets the rule there has passed.
 */
export function decisionLabel(outcome: string | null | undefined, progression?: string | null): string {
  if (outcome === 'Pass') return progression === 'EligibleForGraduation' || progression === 'Graduated' ? 'Passed' : 'Promoted';
  return outcome === 'Fail' ? 'Not promoted' : 'Not decided';
}

export function DecisionBadge({ outcome, progression }: { outcome: ResultOutcome; progression?: string | null }) {
  const tr = useT();
  return (
    <span className={badge(outcome)} title={outcome === 'Pending' ? tr('Not all results of the year are published yet') : PROMOTION_RULE}>
      {tr(decisionLabel(outcome, progression))}
    </span>
  );
}

/** Where the decision stands in the office: a calculated promotion registers nobody until it is approved. */
export function approvalLabel(progression: string | null | undefined, status?: string | null): string {
  switch (progression) {
    case 'Promoted': return 'Approved: registered in the next grade';
    case 'Repeating': return 'Approved: registered to repeat the grade';
    case 'Graduated': return 'Approved: graduated';
    case 'EligibleForPromotion': return 'Pending approval by the Registrar';
    case 'EligibleForRepeating': return 'Pending registration to repeat the grade';
    case 'EligibleForGraduation': return 'Pending graduation approval';
    default: return status === 'SupplementaryEligible' || status === 'SupplementaryPending' ? 'Supplementary examination in progress' : 'Waiting for results';
  }
}
