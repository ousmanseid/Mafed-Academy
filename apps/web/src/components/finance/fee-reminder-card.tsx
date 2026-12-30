'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { billingGet, billingPost, ETB } from './billing-client';

interface FeeReminderStatus {
  enabled: boolean;
  dueCount: number;
  overdueCount: number;
  withoutGuardianCount: number;
  due: Array<{
    studentEnrollmentId: string;
    studentCode: string;
    studentName: string;
    grade: string;
    unpaidEtb: number;
    firstDueDate: string;
    overdue: boolean;
    guardianInformed: boolean;
  }>;
  lastSentAt: string | null;
}

const students = (n: number) => `${n} ${n === 1 ? 'student' : 'students'}`;

/** Automatic fee reminders: the switch, and who would be contacted now. */
export function FeeReminderCard() {
  const [status, setStatus] = useState<FeeReminderStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showList, setShowList] = useState(false);

  const load = useCallback(async () => {
    try {
      const latest = await billingGet<FeeReminderStatus>('reminders');
      setStatus(latest);
      setError(null);
      return latest;
    } catch (e: any) {
      setError(e?.message || 'The fee reminders could not be loaded.');
      return null;
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const change = async (enabled: boolean) => {
    setBusy(true);
    try {
      if (enabled) {
        // The number in the question must be the current one, not the one from when the page was opened.
        const latest = await load();
        if (!latest) return;
        const go = await confirmDialog({
          title: 'Switch fee reminders on?',
          message:
            latest.dueCount > 0
              ? `Reminders for ${students(latest.dueCount)} go out within 15 minutes, or from 9:00 if it is outside 9:00 to 17:00. Check the list first.`
              : 'Nobody is due a reminder now. Families are contacted when a fee comes due.',
          confirmLabel: 'Switch on',
        });
        if (!go) return;
      }
      setStatus(await billingPost<FeeReminderStatus>('reminders/switch', { enabled }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'The change was not saved.');
    } finally {
      setBusy(false);
    }
  };

  if (!status && !error) return null;
  return (
    <Card className="p-5 border-slate-200 bg-white" data-testid="fee-reminder-card">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BellRing className="w-4 h-4 text-slate-500" /> Fee reminders
            {status && <Badge variant={status.enabled ? 'active' : 'neutral'} data-testid="fee-reminder-state">{status.enabled ? 'On' : 'Off'}</Badge>}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Sent 3 days before a fee is due, then weekly while it is unpaid, at most 3 times. Students and their verified guardians get an
            email and an in-app notice. Guardians who chose SMS also get a text.
          </p>
          {status?.lastSentAt && <p className="mt-1 text-xs text-slate-500">Last sent {new Date(status.lastSentAt).toLocaleString()}</p>}
        </div>
        {status && (
          <Button size="sm" variant={status.enabled ? 'outline' : undefined} className="text-xs whitespace-nowrap" disabled={busy} onClick={() => void change(!status.enabled)}>
            {status.enabled ? 'Switch off' : 'Switch on'}
          </Button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
      {status && status.dueCount === 0 && <p className="mt-3 text-xs text-slate-600">Nobody is due a reminder now.</p>}
      {status && status.dueCount > 0 && (
        <div className="mt-3 text-xs text-slate-700">
          <p>
            <strong>{students(status.dueCount)}</strong> due a reminder now, {status.overdueCount} of them overdue.
            {status.withoutGuardianCount > 0 && ` For ${status.withoutGuardianCount}, only the student is told, because no verified guardian may see the fees.`}
          </p>
          <button type="button" className="mt-1 font-semibold text-blue-700 hover:underline" aria-expanded={showList} onClick={() => setShowList((v) => !v)}>
            {showList ? 'Hide the list' : 'Show the list'}
          </button>
          {showList && (
            <div className="mt-2 overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
              <table className="w-full">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-1.5 pr-3">Student</th>
                    <th className="py-1.5 pr-3">Grade</th>
                    <th className="py-1.5 pr-3 text-right">Unpaid</th>
                    <th className="py-1.5 pr-3">First due date</th>
                    <th className="py-1.5">Told</th>
                  </tr>
                </thead>
                <tbody>
                  {status.due.map((d) => (
                    <tr key={d.studentEnrollmentId} className="border-b border-slate-100" data-testid="fee-reminder-row">
                      <td className="py-1.5 pr-3">{d.studentName} <span className="text-slate-500">{d.studentCode}</span></td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{d.grade}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums whitespace-nowrap">{ETB(d.unpaidEtb)}</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{d.firstDueDate}{d.overdue ? ' (overdue)' : ''}</td>
                      <td className="py-1.5">{d.guardianInformed ? 'Student and guardian' : 'Student only'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {status.dueCount > status.due.length && <p className="mt-2 text-slate-500">Showing the first {status.due.length}.</p>}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
