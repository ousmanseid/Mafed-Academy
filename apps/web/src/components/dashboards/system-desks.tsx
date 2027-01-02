'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isCachedAnswerFresh } from '@/lib/client-cache';
import { useFirstAnswer, useFirstMoment } from '@/lib/first-answers';
import Link from '@/components/ui/link';
import { AlertTriangle, CheckCircle, HelpCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { readable } from '@/lib/display-text';
import { recordsApi } from '@/components/student-records/api';
import { smsStateLabel } from '@/lib/sms-status';
import type { TelemetryData } from '@/lib/use-superadmin-store';
import type { ItSupportOverviewData, ItTicketItem } from '@/lib/use-itsupport-store';
import type { AcademicCalendarTerm } from '@/lib/admin-data';
import type { BoardEnrollment, BoardResolutionItem, FiduciaryQuarterSummary } from '@/lib/board-data';
import { EmptyNote, LoadingLines, Panel, PanelLink, ValueBars } from './parts';

const DAY = 86_400_000;

/* -------------------------------------------------------------- Super Admin */

interface SecurityChecks {
  keys: Array<{ state: 'Ready' | 'Development value' | 'Missing' }>;
  checks: Array<{ passed: boolean }>;
}

const SECURITY_URL = '/api/v1/superadmin/security-status';

export interface HealthLine {
  key: string;
  label: string;
  /** null: not known (yet). */
  ok: boolean | null;
  detail: string;
  href: string;
}

export function backupAge(createdAt: string | null | undefined, now: number): { ok: boolean; text: string } {
  const at = createdAt ? new Date(createdAt).getTime() : NaN;
  if (Number.isNaN(at)) return { ok: false, text: 'No backup yet' };
  const hours = Math.max(0, Math.floor((now - at) / 3_600_000));
  const text = hours < 1 ? 'Less than an hour ago' : hours < 48 ? `${hours} hour${hours === 1 ? '' : 's'} ago` : `${Math.floor(hours / 24)} days ago`;
  return { ok: hours < 48, text };
}

export function healthLines(t: TelemetryData | null, locked: number | null, security: SecurityChecks | null | undefined, now: number): HealthLine[] {
  const backup = t ? backupAge(t.latestBackup?.createdAt, now) : null;
  // The SMS page, like the security checks, is open to the Super Admin only.
  const lines: HealthLine[] = [
    { key: 'database', label: 'Database', ok: t ? t.databaseConnected : null, detail: t ? (t.databaseConnected ? 'Connected' : 'Not connected') : '…', href: '/admin/super/telemetry' },
    { key: 'backup', label: 'Last backup made in Mafed', ok: backup?.ok ?? null, detail: backup?.text ?? '…', href: '/admin/super/backups' },
    { key: 'audit', label: 'Activity history', ok: t ? t.immutableAuditTriggerActive : null, detail: t ? (t.immutableAuditTriggerActive ? 'Protected from changes' : 'Not protected') : '…', href: '/admin/super/audit' },
    { key: 'email', label: 'Email', ok: t ? t.mailerConfigured : null, detail: t ? (t.mailerConfigured ? 'Set up' : 'Not set up') : '…', href: '/admin/super/integrations' },
    { key: 'sms', label: 'SMS', ok: t ? t.smsState === 'ON' : null, detail: t ? smsStateLabel(t.smsState) : '…', href: security !== undefined ? '/admin/super/sms' : '/admin/super/telemetry' },
    { key: 'keleme', label: 'Keleme', ok: t ? t.kelemeAiConfigured : null, detail: t ? (t.kelemeAiConfigured ? 'Set up' : 'Not set up') : '…', href: '/admin/super/integrations' },
    { key: 'locked', label: 'Locked accounts', ok: locked === null ? null : locked === 0, detail: locked === null ? '…' : locked === 0 ? 'None' : `${locked} locked`, href: '/admin/super/sessions' },
  ];
  // undefined: this person may not read the security checks.
  if (security !== undefined) {
    const open = security ? security.checks.filter((c) => !c.passed).length + security.keys.filter((k) => k.state !== 'Ready').length : null;
    lines.push({ key: 'security', label: 'Security checks', ok: open === null ? null : open === 0, detail: open === null ? '…' : open === 0 ? 'All passed' : `${open} to look at`, href: '/admin/super/security' });
  }
  return lines;
}

export function SystemHealth({ telemetry, locked, isSuperAdmin, figures }: { telemetry: TelemetryData | null; locked: number | null; isSuperAdmin: boolean; figures: Array<{ label: string; value: string }> }) {
  const first = useFirstAnswer<any>(SECURITY_URL);
  const [security, setSecurity] = useState<SecurityChecks | null>(first ? (first.data ?? first) : null);
  const [now, setNow] = useState(useFirstMoment() ?? 0);
  const load = useCallback(async () => {
    try {
      setSecurity(await recordsApi<SecurityChecks>(SECURITY_URL));
    } catch {
      setSecurity(null);
    }
  }, []);
  // Read once at the start, and again with every later reading of the system. The first reading arrives a moment after
  // the page opens and is no reason to ask twice.
  const seen = useRef<TelemetryData | null | undefined>(undefined);
  useEffect(() => {
    setNow(Date.now());
    // undefined: the page has just opened; then the checks may have come with it.
    const firstReading = seen.current === undefined ? isCachedAnswerFresh(SECURITY_URL) : telemetry !== null && seen.current === null;
    seen.current = telemetry;
    if (isSuperAdmin && !firstReading) void load();
  }, [isSuperAdmin, load, telemetry]);

  // The backup page and the security page are open to the Super Admin only.
  const lines = healthLines(telemetry, locked, isSuperAdmin ? security : undefined, now).filter((l) => isSuperAdmin || l.key !== 'backup');
  const wrong = lines.filter((l) => l.ok === false);
  const known = lines.every((l) => l.ok !== null);
  return (
    <section aria-label="System state" className="overflow-hidden rounded-xl border border-stitch-border bg-white">
      <div className={cn('flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-4', wrong.length > 0 ? 'bg-amber-100' : known ? 'bg-emerald-50' : 'bg-slate-100')}>
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
          {wrong.length > 0 ? <AlertTriangle className="h-5 w-5 text-amber-800" aria-hidden="true" /> : known ? <CheckCircle className="h-5 w-5 text-emerald-700" aria-hidden="true" /> : <HelpCircle className="h-5 w-5 text-slate-500" aria-hidden="true" />}
          {wrong.length > 0 ? `${wrong.length} thing${wrong.length === 1 ? '' : 's'} to look at` : known ? 'Everything works' : 'Checking the system…'}
        </h2>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {figures.map((f) => (
            <div key={f.label} className="flex items-baseline gap-1.5"><dt className="text-slate-700">{f.label}</dt><dd className="font-extrabold tabular-nums text-slate-900">{f.value}</dd></div>
          ))}
        </dl>
      </div>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-4">
        {lines.map((l) => (
          <li key={l.key}>
            <Link href={l.href} className="flex h-full items-start gap-3 px-5 py-4 hover:bg-slate-50">
              {l.ok === null ? <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-label="Not known" /> : l.ok ? <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-label="Good" /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-label="Look at this" />}
              <span className="min-w-0">
                <span className="block text-sm font-bold text-slate-900">{l.label}</span>
                <span className={cn('block text-sm', l.ok === false ? 'font-semibold text-amber-900' : 'text-slate-600')}>{l.detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* --------------------------------------------------------------- IT Support */

const TICKET_COLUMNS = [
  { status: 'Open', title: 'New' },
  { status: 'InProgress', title: 'Being worked on' },
  { status: 'EscalatedToSuperAdmin', title: 'With the Super Admin' },
] as const;

export function waitingDays(createdAt: string, now: number): string {
  const days = Math.floor((now - new Date(createdAt).getTime()) / DAY);
  return Number.isNaN(days) ? '' : days <= 0 ? 'today' : days === 1 ? '1 day' : `${days} days`;
}

export function TicketBoard({ tickets, loaded }: { tickets: ItTicketItem[]; loaded: boolean }) {
  const now = Date.now();
  return (
    <Panel title="IT Helpdesk & Incident Queue" action={<PanelLink href="/it-support/tickets">All tickets</PanelLink>}>
      <div className="grid gap-4 md:grid-cols-3">
        {TICKET_COLUMNS.map((col) => {
          const rows = tickets.filter((t) => t.status === col.status).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          return (
            <div key={col.status} className="min-w-0 rounded-lg bg-slate-100 p-3">
              <h3 className="flex items-baseline justify-between text-sm font-bold text-slate-900">{col.title} <span className="text-lg tabular-nums">{loaded ? rows.length : '…'}</span></h3>
              <ul className="mt-2 space-y-2">
                {rows.slice(0, 4).map((t) => (
                  <li key={t.id}>
                    <Link href="/it-support/tickets" className="block rounded-lg border border-slate-200 bg-white px-3 py-2 hover:border-[#0B1843]">
                      <span className="block break-words text-sm font-semibold text-slate-900">{t.summary}</span>
                      <span className="block text-xs text-slate-600">{t.requesterName} · {readable(t.category)}</span>
                      <span className="block text-xs text-slate-500">{t.ticketCode} · waiting {waitingDays(t.createdAt, now)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {loaded && rows.length === 0 && <p className="mt-1 text-xs text-slate-600">No ticket here</p>}
              {rows.length > 4 && <p className="mt-2 text-xs text-slate-600">and {rows.length - 4} more</p>}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function EquipmentState({ metrics }: { metrics: ItSupportOverviewData['metrics'] | null }) {
  const row = (label: string, working: number, total: number, href: string) => (
    <li key={label}>
      <Link href={href} className="-mx-2 block rounded-lg px-2 py-2 hover:bg-slate-50">
        <span className="flex justify-between text-sm"><span className="text-slate-700">{label}</span><strong className="tabular-nums text-slate-900">{total > 0 ? `${working} of ${total}` : 'None recorded'}</strong></span>
        <span className="mt-1.5 block h-2 rounded bg-slate-100" aria-hidden="true"><span className="block h-full rounded bg-[#047857]" style={{ width: total > 0 ? `${(working / total) * 100}%` : 0 }} /></span>
      </Link>
    </li>
  );
  return (
    <Panel title="Working now">
      {!metrics ? <LoadingLines /> : (
        <>
          <ul className="space-y-2">
            {row('Computers online', metrics.onlineWorkstationsCount, metrics.totalWorkstationsCount, '/it-support/workstations')}
            {row('Wi-Fi points working', metrics.operationalApsCount, metrics.totalApsCount, '/it-support/network')}
          </ul>
          <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">System</dt><dd className="font-bold text-slate-900">{readable(metrics.dbStatus) || 'Unknown'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">People signed in</dt><dd className="font-bold tabular-nums text-slate-900">{metrics.activeSessionsCount}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Locked accounts</dt><dd className={cn('font-bold tabular-nums', metrics.lockedAccountsCount > 0 ? 'text-amber-800' : 'text-slate-900')}>{metrics.lockedAccountsCount}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Equipment and licenses</dt><dd className="font-bold tabular-nums text-slate-900">{metrics.hardwareAssetsCount} and {metrics.softwareLicensesCount}</dd></div>
          </dl>
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------ Administrator */

/** How much of a term has passed, 0 to 100. */
export function termProgress(term: Pick<AcademicCalendarTerm, 'startDate' | 'endDate'>, now: number): number {
  const start = new Date(`${term.startDate}T00:00:00`).getTime();
  const end = new Date(`${term.endDate}T00:00:00`).getTime() + DAY;
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  return Math.round(Math.min(1, Math.max(0, (now - start) / (end - start))) * 100);
}

const shortDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export function SchoolYearLine({ terms, yearName, week, loaded }: { terms: AcademicCalendarTerm[]; yearName: string; week: number | null; loaded: boolean }) {
  const now = Date.now();
  const rows = [...terms].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const current = rows.find((t) => t.status === 'CURRENT');
  return (
    <Panel title={yearName || 'School year'} action={<PanelLink href="/admin/calendar">Calendar</PanelLink>}>
      {rows.length === 0 ? (
        loaded ? <EmptyNote>No semester dates are set for this year.</EmptyNote> : <LoadingLines rows={2} />
      ) : (
        <>
          <p className="text-2xl font-extrabold text-slate-900">{current ? `${current.name}${week ? `, week ${week}` : ''}` : 'No semester is running now'}</p>
          <ol className="mt-4 grid gap-4 sm:grid-flow-col sm:auto-cols-fr">
            {rows.map((t) => (
              <li key={t.id} className="min-w-0">
                <div className="h-3 overflow-hidden rounded bg-slate-200" aria-hidden="true"><div className="h-full bg-[#257de0]" style={{ width: `${termProgress(t, now)}%` }} /></div>
                <p className="mt-2 text-sm font-bold text-slate-900">{t.name}<span className="ml-2 text-xs font-semibold text-slate-500">{t.status === 'CURRENT' ? 'Running' : t.status === 'UPCOMING' ? 'Not started' : 'Finished'}</span></p>
                <p className="text-xs text-slate-600">{shortDate(t.startDate)} to {shortDate(t.endDate)}</p>
              </li>
            ))}
          </ol>
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------- School Board */

const etb = (n: number) => `ETB ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

export function BoardFees({ fees, loaded }: { fees: FiduciaryQuarterSummary | undefined; loaded: boolean }) {
  const share = fees && fees.totalInvoicedEtb > 0 ? Math.min(100, fees.collectionRatePercent) : null;
  return (
    <Panel title="Fees of the year" action={<PanelLink href="/board/fiduciary">Details</PanelLink>}>
      {!fees ? (
        loaded ? <EmptyNote>The fee figures are not available.</EmptyNote> : <LoadingLines />
      ) : (
        <>
          <p className="text-4xl font-extrabold text-slate-900">{share === null ? '—' : `${share}%`}</p>
          <p className="text-sm text-slate-600">{share === null ? 'No fees have been billed yet' : 'of the billed fees has been collected'}</p>
          <div className="mt-4 h-4 overflow-hidden rounded bg-amber-200" aria-hidden="true"><div className="h-full bg-[#047857]" style={{ width: `${share ?? 0}%` }} /></div>
          <dl className="mt-4 space-y-2 text-sm">
            {([['Billed', fees.totalInvoicedEtb], ['Collected', fees.totalCollectedEtb], ['Still to pay', fees.totalOutstandingEtb]] as const).map(([label, n]) => (
              <div key={label} className="flex justify-between"><dt className="text-slate-600">{label}</dt><dd className="font-bold tabular-nums text-slate-900">{etb(n)}</dd></div>
            ))}
          </dl>
        </>
      )}
    </Panel>
  );
}

export function BoardStudents({ enrollment, loaded }: { enrollment: BoardEnrollment | null; loaded: boolean }) {
  return (
    <Panel title="Students by grade" action={<PanelLink href="/board/academics">Benchmarks</PanelLink>}>
      {!enrollment ? (
        loaded ? <EmptyNote>The student figures are not available.</EmptyNote> : <LoadingLines rows={4} />
      ) : enrollment.byGrade.length === 0 ? (
        <EmptyNote>No students are enrolled this year.</EmptyNote>
      ) : (
        <>
          <p className="mb-4 text-sm text-slate-600">
            <strong className="mr-1.5 text-4xl font-extrabold text-slate-900">{enrollment.total.toLocaleString()}</strong>
            students{enrollment.seats > 0 ? `, ${enrollment.seatsTaken.toLocaleString()} of ${enrollment.seats.toLocaleString()} places filled` : ''}
          </p>
          <ValueBars rows={enrollment.byGrade.map((g) => ({ label: g.gradeName, value: g.count }))} />
        </>
      )}
    </Panel>
  );
}

export function BoardDecisions({ decisions, pendingExpulsions, loaded }: { decisions: BoardResolutionItem[]; pendingExpulsions: number; loaded: boolean }) {
  const rows = [...decisions].sort((a, b) => b.decidedAt.localeCompare(a.decidedAt)).slice(0, 5);
  return (
    <Panel title="Decisions of the Board" action={<PanelLink href="/board/governance">All decisions ({loaded ? decisions.length : '…'})</PanelLink>}>
      {pendingExpulsions > 0 && (
        <Link href="/board/expulsions" className="mb-4 flex items-center gap-3 rounded-lg bg-amber-100 px-4 py-3 text-sm font-bold text-amber-900 hover:bg-amber-200">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> {pendingExpulsions} serious student case{pendingExpulsions === 1 ? '' : 's'} without a Board decision
        </Link>
      )}
      {rows.length === 0 ? (
        loaded ? <EmptyNote>No decision has been recorded yet.</EmptyNote> : <LoadingLines />
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((d) => (
            <li key={d.id} className="grid gap-x-4 py-3 first:pt-0 last:pb-0 sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
              <span className="text-sm tabular-nums text-slate-500">{d.decidedAt}</span>
              <span className="min-w-0 text-sm font-semibold text-slate-900">{d.summary}</span>
              <span className="text-xs text-slate-500">{readable(d.decisionType)} · {d.decisionNumber}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
