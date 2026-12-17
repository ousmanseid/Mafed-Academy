'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Mail, RotateCcw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface LogRow {
  id: string;
  templateType: string;
  recipientEmail: string;
  senderEmail: string;
  subject: string;
  deliveryStatus: string;
  errorMessage: string | null;
  retryable: boolean;
  sensitive?: boolean;
  createdAt: string;
}
interface Payload {
  logs: LogRow[];
  smtpConfigured: boolean;
  officialEmail: string;
  sendingAccount: string | null;
  smtpHost: string | null;
  linkBaseUrl: string | null;
  warnings: string[];
  summary: { days: number; sent: number; failed: number; notConfigured: number } | null;
}

const STATUS_STYLE: Record<string, string> = {
  SENT: 'bg-emerald-100 text-emerald-800',
  SEND_FAILED: 'bg-red-100 text-red-800',
  SMTP_NOT_CONFIGURED: 'bg-amber-100 text-amber-900',
};

/** Super Admin: every outgoing email (status, error), the sending identity, and safe retry of failures. */
export default function EmailDeliveryPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ limit: '200', ...(status ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}) });
      const res = await fetch(`/api/v1/superadmin/emails?${q.toString()}`, { cache: 'no-store', credentials: 'include' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || 'The email log could not be loaded.');
      setData((body?.data ?? body) as Payload);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  const retry = async (row: LogRow) => {
    setBusyId(row.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/superadmin/emails/${row.id}/retry`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await res.json().catch(() => null);
      const result = body?.data ?? body;
      if (!res.ok || !result?.sent) throw new Error(result?.error || body?.error?.message || 'The email was not sent.');
      setFeedback(`Sent again to ${row.recipientEmail}.`);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-700 uppercase tracking-wider mb-1">
          <Mail className="w-4 h-4" /> Platform operations
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">Email delivery</h1>
        <p className="text-xs text-slate-500 mt-1">
          Every email the system sends, with its delivery result. Failed ordinary emails can be sent again; activation and password
          emails are never replayed (their links are single-use): re-issue them from the Registrar guardian page, HR or IT password reset.
        </p>
      </div>

      {data && (
        <Card className="p-4 bg-white border-slate-200 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div>
            <p className="text-[10px] uppercase font-bold text-slate-500">Official sender</p>
            <p className="font-mono font-bold text-slate-900">{data.officialEmail}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-slate-500">Authenticated SMTP account</p>
            <p className="font-mono text-slate-900">{data.sendingAccount ?? 'not configured'} {data.smtpHost ? `· ${data.smtpHost}` : ''}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-slate-500">Links point to</p>
            <p className="font-mono text-slate-900">{data.linkBaseUrl}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-slate-500">Last {data.summary?.days ?? 7} days</p>
            <p className="text-slate-900">
              <span className="font-bold text-emerald-700">{data.summary?.sent ?? 0} sent</span> ·{' '}
              <span className="font-bold text-red-700">{data.summary?.failed ?? 0} failed</span> ·{' '}
              <span className="font-bold text-amber-700">{data.summary?.notConfigured ?? 0} not sent (SMTP off)</span>
            </p>
          </div>
        </Card>
      )}
      {(data?.warnings.length ?? 0) > 0 && (
        <div role="alert" className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-1">
          {data!.warnings.map((w) => (
            <p key={w} className="flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {w}
            </p>
          ))}
        </div>
      )}
      {feedback && (
        <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs font-bold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {feedback}
        </div>
      )}
      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs font-bold text-red-700">{error}</div>
      )}

      <Card className="p-4 bg-white border-slate-200 space-y-3">
        <div className="flex flex-wrap gap-2">
          <select className="h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Delivery status">
            <option value="">All results</option>
            <option value="SENT">Sent</option>
            <option value="SEND_FAILED">Failed</option>
            <option value="SMTP_NOT_CONFIGURED">Not sent (SMTP off)</option>
          </select>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search recipient, subject or type" className="max-w-xs h-9 text-xs" aria-label="Search emails" />
        </div>
        {loading && !data ? (
          <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" data-testid="email-log">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 px-2">When</th>
                  <th className="py-2 px-2">Recipient</th>
                  <th className="py-2 px-2">Subject / type</th>
                  <th className="py-2 px-2">From</th>
                  <th className="py-2 px-2">Result</th>
                  <th className="py-2 px-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.logs ?? []).map((row) => (
                  <tr key={row.id}>
                    <td className="py-1.5 px-2 whitespace-nowrap text-slate-600">{new Date(row.createdAt).toLocaleString()}</td>
                    <td className="py-1.5 px-2 font-mono">{row.recipientEmail}</td>
                    <td className="py-1.5 px-2">
                      <p className="font-semibold text-slate-900">{row.subject}</p>
                      <p className="text-[10px] text-slate-500">{row.templateType}</p>
                    </td>
                    <td className="py-1.5 px-2 font-mono text-[10px]">{row.senderEmail}</td>
                    <td className="py-1.5 px-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${STATUS_STYLE[row.deliveryStatus] ?? 'bg-slate-100 text-slate-700'}`}>{row.deliveryStatus}</span>
                      {row.errorMessage && row.deliveryStatus !== 'SENT' && <p className="text-[10px] text-red-700 mt-0.5 max-w-xs">{row.errorMessage}</p>}
                    </td>
                    <td className="py-1.5 px-2">
                      {row.deliveryStatus !== 'SENT' && row.retryable ? (
                        <Button variant="outline" disabled={busyId === row.id} onClick={() => void retry(row)} className="h-7 text-[10px] font-bold">
                          {busyId === row.id ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <RotateCcw className="w-3 h-3 mr-1" />} Send again
                        </Button>
                      ) : row.deliveryStatus !== 'SENT' && row.sensitive ? (
                        <span className="text-[10px] text-slate-500">Re-issue the link (single-use)</span>
                      ) : (
                        <span className="text-[10px] text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {(data?.logs ?? []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">No emails match.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
