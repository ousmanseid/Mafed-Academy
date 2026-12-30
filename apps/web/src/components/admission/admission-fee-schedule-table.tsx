'use client';

import React from 'react';
import { readable } from '@/lib/display-text';

export type AdmissionFeeStage = 'Application' | 'Registration' | 'AfterEnrollment';

export interface AdmissionFeeLineView {
  feeItemId: string;
  category: string;
  name: string;
  description: string | null;
  amountEtb: number;
  stage: AdmissionFeeStage;
  recurring: boolean;
  periodCount: number;
  appliesTo: string;
  dueDate: string | null;
}

export interface AdmissionFeeScheduleView {
  academicYear: { id: string; code: string; name: string } | null;
  grade: { id: string; name: string; gradeNumber: number } | null;
  tariff: { id: string; name: string; versionNo: number; effectiveFrom: string } | null;
  fees: AdmissionFeeLineView[];
}

const etb = (n: number) => `${n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ETB`;

/** When the applicant pays the line, and its status before the application is submitted. */
function whenPayable(line: AdmissionFeeLineView): { when: string; status: string } {
  if (line.stage === 'Application') return { when: 'Before you submit the application (Chapa). Non-refundable.', status: 'Not paid yet' };
  if (line.stage === 'Registration') return { when: 'After Admissions approves the application, before registration (Chapa)', status: 'Not due yet' };
  return {
    when: line.recurring
      ? `Billed monthly after enrollment: ${line.periodCount} months, ${etb(Math.round(line.amountEtb * line.periodCount * 100) / 100)} for the year`
      : 'Billed once after enrollment',
    status: 'Not due yet',
  };
}

/**
 * The fees Finance published for this applicant (grade and admission year), read from the published tariff.
 * Nothing is shown as payable when no tariff is published: there are no built-in amounts.
 */
export function AdmissionFeeScheduleTable({
  schedule,
  state,
}: {
  schedule: AdmissionFeeScheduleView | null;
  state: 'loading' | 'ready' | 'error';
}) {
  if (state === 'loading') {
    return (
      <p className="text-xs text-slate-500" role="status" data-testid="fee-schedule-loading">
        Loading the fees published by the Finance Office…
      </p>
    );
  }
  if (state === 'error' || !schedule) {
    return (
      <p className="text-xs text-rose-700" role="alert" data-testid="fee-schedule-error">
        The school fees could not be loaded right now. You can still submit; the fee is shown again on the next screen before you pay.
      </p>
    );
  }
  if (!schedule.tariff || schedule.fees.length === 0) {
    return (
      <p className="text-xs p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900" data-testid="fee-schedule-empty">
        The Finance Office has not published the fees for {schedule.grade?.name ?? 'this grade'}
        {schedule.academicYear ? ` in ${schedule.academicYear.name}` : ''} yet. You can submit your application now; any fee
        will be shown in your application status page once it is published.
      </p>
    );
  }
  return (
    <div className="space-y-2" data-testid="fee-schedule">
      <p className="text-xs text-slate-600">
        Fees for <strong className="text-slate-800">{schedule.grade?.name ?? 'all grades'}</strong>
        {schedule.academicYear ? (
          <>
            {' '}
            · academic year <strong className="text-slate-800">{schedule.academicYear.name}</strong>
          </>
        ) : null}{' '}
        · published tariff <strong className="text-slate-800">{schedule.tariff.name}</strong> (v{schedule.tariff.versionNo})
      </p>
      <div className="overflow-x-auto rounded-xl border border-slate-200" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500 text-[11px] uppercase tracking-wide">
            <tr>
              <th className="text-left font-semibold px-3 py-2">Fee</th>
              <th className="text-left font-semibold px-3 py-2">Applies to</th>
              <th className="text-right font-semibold px-3 py-2">Amount</th>
              <th className="text-left font-semibold px-3 py-2">When you pay</th>
              <th className="text-left font-semibold px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {schedule.fees.map((line) => {
              const { when, status } = whenPayable(line);
              return (
                <tr key={line.feeItemId} data-testid={`fee-line-${line.category.toLowerCase()}`}>
                  <td className="px-3 py-2 align-top">
                    <span className="font-semibold text-slate-800 block">{line.name}</span>
                    {line.description && line.description !== line.name ? (
                      <span className="text-[11px] text-slate-500">{line.description}</span>
                    ) : (
                      <span className="text-[11px] text-slate-500">{readable(line.category)}</span>
                    )}
                    {line.dueDate ? <span className="block text-[11px] text-slate-500">Deadline {line.dueDate}</span> : null}
                  </td>
                  <td className="px-3 py-2 align-top text-slate-600">{line.appliesTo}</td>
                  <td className="px-3 py-2 align-top text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                    {etb(line.amountEtb)}
                    {line.recurring ? <span className="block text-[10px] font-sans font-normal text-slate-500">per month</span> : null}
                  </td>
                  <td className="px-3 py-2 align-top text-slate-600">{when}</td>
                  <td className="px-3 py-2 align-top">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold whitespace-nowrap">{readable(status)}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
