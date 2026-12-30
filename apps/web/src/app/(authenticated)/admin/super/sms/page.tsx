'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { apiErrorMessage, formatDateTime } from '@/components/profile/profile-model';
import { readable } from '@/lib/display-text';
import { smsStateDetail, smsStateLabel, type SmsState } from '@/lib/sms-status';
import { toast } from '@/lib/toast';

const API = '/api/v1/superadmin/sms';

interface Status {
  state: SmsState;
  enabled: boolean;
  workerOnline: boolean;
  problems: string[];
  senderId: string | null;
  last7Days: Record<string, number>;
}

interface Message {
  id: string;
  template: string;
  phone: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  canResend: boolean;
}

const STATUS_TEXT: Record<string, { text: string; style: string }> = {
  Pending: { text: 'Waiting', style: 'bg-amber-100 text-amber-900' },
  Sending: { text: 'Sending', style: 'bg-amber-100 text-amber-900' },
  Accepted: { text: 'Accepted by provider', style: 'bg-emerald-50 text-emerald-700' },
  Delivered: { text: 'Delivered', style: 'bg-emerald-100 text-emerald-800' },
  Failed: { text: 'Failed', style: 'bg-red-100 text-red-800' },
  Unknown: { text: 'Not certain: may have gone out', style: 'bg-slate-200 text-slate-800' },
  Expired: { text: 'Not sent: too late or no longer needed', style: 'bg-slate-100 text-slate-700' },
};

/** The codes the worker stores, in plain words. An unknown code is shown as it is. */
const REASON_TEXT: Record<string, string> = {
  NO_LONGER_APPLIES: 'Corrected, refunded or no longer wanted before it was sent',
  NUMBER_NOT_SUPPORTED: 'The provider reaches only numbers that start with 09',
  UNDELIVERED: 'The phone was off, out of reach or not in use',
  PROVIDER_10000: 'The provider does not accept this number',
  PROVIDER_10002: 'The campaign is not active in the SMS Ethiopia account',
  PROVIDER_10005: 'No SMS left in the package: buy more in the SMS Ethiopia account',
  PROVIDER_10006: 'The sender name is not approved yet',
  PROVIDER_10007: 'Test account: this number must first be verified in SMS Ethiopia',
  HTTP_401: 'The API key is wrong or switched off',
  HTTP_429: 'Too many messages at once',
};

async function call<T>(url: string, init: RequestInit | undefined, fallback: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', credentials: 'include', ...init });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(apiErrorMessage(body, fallback));
  return (body?.data ?? body) as T;
}

/** SMS for the Super Admin: whether it works, the on/off switch and what happened to each message. */
export default function SmsPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    try {
      const query = new URLSearchParams({ page: String(page), ...(filter ? { status: filter } : {}) });
      const [nextStatus, list] = await Promise.all([
        call<Status>(API, undefined, 'The SMS status could not be loaded.'),
        call<{ items: Message[]; totalPages: number }>(`${API}/messages?${query}`, undefined, 'The SMS history could not be loaded.'),
      ]);
      if (mine !== latest.current) return;
      setStatus(nextStatus);
      setMessages(list.items);
      setTotalPages(list.totalPages);
      setError(null);
    } catch (err) {
      if (mine === latest.current) setError((err as Error).message);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const switchTo = async (enabled: boolean) => {
    setBusy('switch');
    try {
      const next = await call<Status>(
        `${API}/switch`,
        { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled }) },
        'The change could not be saved.',
      );
      setStatus(next);
      setConfirming(false);
      toast.success(enabled ? 'SMS is on.' : 'SMS is off.');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const resend = async (id: string) => {
    setBusy(id);
    try {
      await call(`${API}/messages/${id}/resend`, { method: 'POST' }, 'The SMS could not be sent again.');
      toast.success('The SMS is waiting to be sent again.');
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const canSwitchOn = status?.state === 'OFF' && status.workerOnline;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">SMS</h1>
        <Button type="button" onClick={() => void load()} disabled={loading} className="bg-stitch-primary text-white text-xs font-bold">
          <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
          <AlertTriangle className="w-4 h-4" /> {error}
        </p>
      )}

      {status && (
        <Card className="p-6 bg-white border-stitch-border space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p data-testid="sms-state" className="text-base font-bold text-slate-900">{smsStateLabel(status.state)}</p>
              <p className="text-xs text-slate-600 mt-1">{smsStateDetail(status.state)}</p>
            </div>
            {status.enabled ? (
              <Button type="button" disabled={busy !== null} onClick={() => void switchTo(false)} className="bg-slate-800 text-white text-xs font-bold">
                Switch SMS off
              </Button>
            ) : confirming ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-800">Real messages will go to families.</span>
                <Button type="button" disabled={busy !== null} onClick={() => void switchTo(true)} className="whitespace-nowrap bg-stitch-primary text-white text-xs font-bold">
                  Yes, switch on
                </Button>
                <button type="button" onClick={() => setConfirming(false)} className="font-bold underline text-slate-700">Cancel</button>
              </div>
            ) : (
              <Button type="button" disabled={!canSwitchOn} onClick={() => setConfirming(true)} className="bg-stitch-primary text-white text-xs font-bold">
                Switch SMS on
              </Button>
            )}
          </div>
          {status.problems.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-amber-900">
              {status.problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
          {!status.workerOnline && <p className="text-xs text-amber-900">The background worker is not running, so nothing can be sent.</p>}
          <p className="text-xs text-slate-600">
            Last 7 days:{' '}
            {Object.keys(status.last7Days).length === 0
              ? 'no messages'
              : Object.entries(status.last7Days).map(([s, n]) => `${STATUS_TEXT[s]?.text ?? s} ${n}`).join(' · ')}
          </p>
        </Card>
      )}

      <Card className="p-6 bg-white border-stitch-border space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900">History</h2>
          <select
            aria-label="Filter by status"
            value={filter}
            onChange={(e) => {
              setPage(1);
              setFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
          >
            <option value="">All statuses</option>
            {Object.entries(STATUS_TEXT).map(([value, s]) => <option key={value} value={value}>{s.text}</option>)}
          </select>
        </div>
        {messages.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto text-stitch-primary" /> : 'No SMS messages.'}
          </div>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  {['Created', 'Message', 'Phone', 'Status', 'Attempts', ''].map((h) => <th key={h} className="py-2 pr-3">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {messages.map((m) => (
                  <tr key={m.id} data-testid="sms-row">
                    <td className="py-3 pr-3 whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                    <td className="py-3 pr-3">{readable(m.template)}</td>
                    <td className="py-3 pr-3 font-mono whitespace-nowrap">{m.phone}</td>
                    <td className="py-3 pr-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 font-bold ${STATUS_TEXT[m.status]?.style ?? ''}`}>
                        {STATUS_TEXT[m.status]?.text ?? m.status}
                      </span>
                      {m.lastError && (
                        <span className="block mt-1 text-[11px] text-slate-500">
                          {REASON_TEXT[m.lastError] ?? m.lastError}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-3">{m.attempts}</td>
                    <td className="py-3 text-right">
                      {m.canResend && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void resend(m.id)}
                          className="inline-flex items-center gap-1 whitespace-nowrap font-bold text-stitch-primary hover:underline disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Send again
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-3 text-xs">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="font-bold disabled:opacity-40">Previous</button>
            <span>Page {page} of {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)} className="font-bold disabled:opacity-40">Next</button>
          </div>
        )}
      </Card>
    </div>
  );
}
