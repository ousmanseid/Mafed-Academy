'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { AlertTriangle, CheckCircle2, Inbox, Loader2, Mail, PlugZap, RotateCcw, Send } from 'lucide-react';
import { toast } from '@/lib/toast';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface LogRow {
  id: string;
  templateType: string;
  recipientEmail: string;
  senderEmail: string;
  replyToEmail?: string;
  subject: string;
  deliveryStatus: string;
  providerResponse?: string | null;
  errorMessage: string | null;
  retryable: boolean;
  sensitive?: boolean;
  failureKind?: 'transient' | 'permanent' | 'uncertain' | null;
  resolvedByRetry?: boolean;
  autoRetryPending?: boolean;
  retryAttempt?: number;
  createdAt: string;
}
interface SmtpCheck {
  ok: boolean;
  ms: number;
  host: string | null;
  error?: string;
}
interface ImapCheck {
  ok: boolean;
  ms: number;
  host: string | null;
  port: number | null;
  mailbox: string;
  messageCount: number | null;
  error?: string;
}
interface ImapHeader {
  seq: number;
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  date: string;
  messageId: string;
  inReplyTo: string;
  matchedRef: string | null;
}
interface ImapPublicConfig {
  configured: boolean;
  host: string | null;
  port: number | null;
  secure: boolean | null;
  account: string | null;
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

const STATUS_STYLE = {
  SENT: 'bg-emerald-100 text-emerald-800',
  SEND_FAILED: 'bg-red-100 text-red-800',
  SMTP_NOT_CONFIGURED: 'bg-amber-100 text-amber-900',
  SUPPRESSED_BY_PREFERENCE: 'bg-slate-100 text-slate-700',
} as const;

/** Plain words for each result. "Accepted" is what SMTP can prove; inbox delivery is not reported by Gmail. */
function resultLabel(row: LogRow): { text: string; style: string } {
  if (row.deliveryStatus === 'SENT') return { text: 'Accepted by mail server', style: STATUS_STYLE.SENT };
  if (row.deliveryStatus === 'SMTP_NOT_CONFIGURED') return { text: 'Not sent: SMTP off', style: STATUS_STYLE.SMTP_NOT_CONFIGURED };
  if (row.deliveryStatus === 'SUPPRESSED_BY_PREFERENCE') return { text: 'Not sent: recipient opted out', style: STATUS_STYLE.SUPPRESSED_BY_PREFERENCE };
  if (row.resolvedByRetry) return { text: 'Failed, then delivered on retry', style: 'bg-emerald-50 text-emerald-700' };
  if (row.autoRetryPending) return { text: `Failed: retrying automatically${row.retryAttempt ? ` (attempt ${row.retryAttempt + 1})` : ''}`, style: 'bg-amber-100 text-amber-900' };
  if (row.failureKind === 'uncertain') return { text: 'Failed: may not have been sent', style: STATUS_STYLE.SEND_FAILED };
  return { text: 'Failed', style: STATUS_STYLE.SEND_FAILED };
}

/** Super Admin: outbound SMTP delivery logs, safe retry, and read-only inbound IMAP inbox check. */
export default function EmailDeliveryPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [imapConfig, setImapConfig] = useState<ImapPublicConfig | null>(null);
  const [replyToEmail, setReplyToEmail] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checking, setChecking] = useState<'verify' | 'test' | 'retry' | 'imap' | 'inbox' | null>(null);
  const [smtpCheck, setSmtpCheck] = useState<SmtpCheck | null>(null);
  const [imapCheck, setImapCheck] = useState<ImapCheck | null>(null);
  const [inboxHeaders, setInboxHeaders] = useState<ImapHeader[] | null>(null);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [inboxTotal, setInboxTotal] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ limit: '200', ...(status ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}) });
      const [logRes, settingsRes] = await Promise.all([
        fetch(`/api/v1/superadmin/emails?${q.toString()}`, { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/superadmin/email-settings', { cache: 'no-store', credentials: 'include' }),
      ]);
      const body = await logRes.json().catch(() => null);
      if (!logRes.ok) throw new Error(body?.error?.message || 'The email log could not be loaded.');
      setData((body?.data ?? body) as Payload);
      if (settingsRes.ok) {
        const sBody = await settingsRes.json().catch(() => null);
        const s = sBody?.data ?? sBody;
        setImapConfig(s?.imap ?? null);
        setReplyToEmail(s?.replyToEmail ?? null);
      }
    } catch (err) {
      toast.error((err as Error).message, { id: 'superadmin-email-log-load' });
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  useRealtimeSync(['admin'], () => void load());

  const retry = async (row: LogRow) => {
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/v1/superadmin/emails/${row.id}/retry`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await res.json().catch(() => null);
      const result = body?.data ?? body;
      if (!res.ok || !result?.sent) throw new Error(result?.error || body?.error?.message || 'The email was not sent.');
      toast.success(`Sent again to ${row.recipientEmail}.`);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const post = async (path: string, body?: unknown) => {
    const res = await fetch(`/api/v1/superadmin/email-settings/${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error?.message || 'The request failed.');
    return json?.data ?? json;
  };

  const verify = async () => {
    setChecking('verify');
    try {
      const result = (await post('verify')) as SmtpCheck;
      setSmtpCheck(result);
      if (result.ok) toast.success(`SMTP signed in to ${result.host} (${result.ms} ms). Nothing was sent.`);
      else toast.error(`SMTP check failed: ${result.error}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setChecking(null);
    }
  };

  const verifyImap = async () => {
    setChecking('imap');
    try {
      const result = (await post('verify-imap')) as ImapCheck;
      setImapCheck(result);
      if (result.ok) {
        toast.success(`IMAP connected to ${result.host}:${result.port} (${result.messageCount ?? 0} messages in ${result.mailbox}, read-only).`);
      } else {
        toast.error(`IMAP check failed: ${result.error}`);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setChecking(null);
    }
  };

  const loadInbox = async () => {
    setChecking('inbox');
    setInboxError(null);
    try {
      const res = await fetch('/api/v1/superadmin/email-settings/inbox?limit=20', {
        cache: 'no-store',
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      const payload = json?.data ?? json;
      if (!res.ok || payload?.ok === false) {
        setInboxError(payload?.error || json?.error?.message || 'Could not inspect IMAP inbox.');
        setInboxHeaders([]);
        return;
      }
      setInboxHeaders(Array.isArray(payload?.messages) ? payload.messages : []);
      setInboxTotal(typeof payload?.totalMessages === 'number' ? payload.totalMessages : null);
    } catch (err) {
      setInboxError((err as Error).message);
      setInboxHeaders([]);
    } finally {
      setChecking(null);
    }
  };

  const sendTest = async () => {
    if (!data) return;
    setChecking('test');
    try {
      const result = await post('test', { to: data.officialEmail });
      if (!result?.sent) throw new Error(result?.error || 'The test email was not accepted.');
      toast.success(
        result.duplicatePrevented ? 'A test email was sent moments ago.' : `Test email accepted by the mail server for ${data.officialEmail}. Check that inbox.`,
      );
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setChecking(null);
    }
  };

  const retryNow = async () => {
    setChecking('retry');
    try {
      const result = await post('retry-failed');
      toast.success(
        result?.attempted ? `${result.sent} of ${result.attempted} waiting emails accepted on retry.` : 'No temporarily failed emails are waiting.',
      );
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setChecking(null);
    }
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-700 uppercase tracking-wider mb-1">
          <Mail className="w-4 h-4" /> Platform operations · Outbound SMTP
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">Email delivery &amp; incoming mail</h1>
        <p className="text-xs text-slate-500 mt-1">
          <strong>SMTP sends</strong> outgoing messages; <strong>IMAP receives</strong> incoming messages and replies.
          &quot;Accepted by mail server&quot; means SMTP accepted the message; it does not prove external inbox placement.
          Activation and password emails are never replayed (their links are single-use): re-issue them from the Registrar guardian page, HR or IT password reset.
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          <Button variant="outline" disabled={checking !== null} onClick={() => void verify()} className="h-8 text-xs font-bold">
            {checking === 'verify' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <PlugZap className="w-3.5 h-3.5 mr-1" />} Check SMTP connection
          </Button>
          <Button variant="outline" disabled={checking !== null || !data?.smtpConfigured} onClick={() => void sendTest()} className="h-8 text-xs font-bold">
            {checking === 'test' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Send className="w-3.5 h-3.5 mr-1" />} Send test to school inbox
          </Button>
          <Button variant="outline" disabled={checking !== null || !data?.smtpConfigured} onClick={() => void retryNow()} className="h-8 text-xs font-bold">
            {checking === 'retry' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5 mr-1" />} Retry waiting emails now
          </Button>
          {smtpCheck && (
            <span role="status" className={`inline-flex items-center gap-1 text-xs font-semibold ${smtpCheck.ok ? 'text-emerald-700' : 'text-red-700'}`}>
              {smtpCheck.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              {smtpCheck.ok ? `SMTP signed in to ${smtpCheck.host} in ${smtpCheck.ms} ms` : smtpCheck.error}
            </span>
          )}
        </div>
      </div>

      {data && (
        <Card className="p-4 bg-white border-slate-200 grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
          <div>
            <p className="text-[10px] uppercase font-bold text-slate-500">Official sender (SMTP)</p>
            <p className="font-mono font-bold text-slate-900">{data.officialEmail}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-slate-500">Reply-To header</p>
            <p className="font-mono text-slate-900">{replyToEmail || data.officialEmail}</p>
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
              <span className="font-bold text-emerald-700">{data.summary?.sent ?? 0} accepted</span> ·{' '}
              <span className="font-bold text-red-700">{data.summary?.failed ?? 0} failed</span> ·{' '}
              <span className="font-bold text-amber-700">{data.summary?.notConfigured ?? 0} off</span>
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

      <Card className="p-4 bg-white border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase font-bold text-indigo-700 flex items-center gap-1.5">
              <Inbox className="w-3.5 h-3.5" /> Incoming mail &amp; replies (IMAP · read-only)
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              {imapConfig?.configured
                ? `Configured for ${imapConfig.account} via ${imapConfig.host}:${imapConfig.port} (${imapConfig.secure ? 'TLS' : 'Plain'}). Uses EXAMINE + BODY.PEEK so unread mail is never altered.`
                : 'IMAP is not configured.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={checking !== null} onClick={() => void verifyImap()} className="h-8 text-xs font-bold">
              {checking === 'imap' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <PlugZap className="w-3.5 h-3.5 mr-1" />} Check incoming inbox (IMAP)
            </Button>
            <Button variant="outline" disabled={checking !== null || !imapConfig?.configured} onClick={() => void loadInbox()} className="h-8 text-xs font-bold">
              {checking === 'inbox' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Inbox className="w-3.5 h-3.5 mr-1" />} Load recent inbox headers
            </Button>
          </div>
        </div>
        {imapCheck && (
          <p role="status" className={`text-xs font-semibold flex items-center gap-1.5 ${imapCheck.ok ? 'text-emerald-700' : 'text-red-700'}`}>
            {imapCheck.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {imapCheck.ok
              ? `IMAP connected to ${imapCheck.host}:${imapCheck.port} in ${imapCheck.ms} ms — ${imapCheck.messageCount ?? 0} message(s) in ${imapCheck.mailbox}.`
              : imapCheck.error}
          </p>
        )}
        {inboxError && (
          <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
            {inboxError}
          </p>
        )}
        {inboxHeaders && (
          <div className="space-y-1.5">
            <p className="text-[11px] text-slate-500">
              Showing latest {inboxHeaders.length} header(s){inboxTotal !== null ? ` out of ${inboxTotal} message(s) in INBOX` : ''}.
            </p>
            <div className="overflow-x-auto border border-slate-100 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 px-2">Date</th>
                    <th className="py-2 px-2">From</th>
                    <th className="py-2 px-2">To / Reply-To</th>
                    <th className="py-2 px-2">Subject</th>
                    <th className="py-2 px-2">Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inboxHeaders.map((m) => (
                    <tr key={`${m.seq}-${m.messageId}`}>
                      <td className="py-1.5 px-2 whitespace-nowrap text-slate-600">{m.date}</td>
                      <td className="py-1.5 px-2 font-mono text-[10px]">{m.from}</td>
                      <td className="py-1.5 px-2 font-mono text-[10px]">
                        <div>{m.to}</div>
                        {m.replyTo && m.replyTo !== m.from && (
                          <div className="text-slate-500">Reply-To: {m.replyTo}</div>
                        )}
                      </td>
                      <td className="py-1.5 px-2 font-semibold text-slate-900">{m.subject}</td>
                      <td className="py-1.5 px-2 font-mono text-[10px] text-indigo-700">{m.matchedRef ?? '—'}</td>
                    </tr>
                  ))}
                  {inboxHeaders.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-500">INBOX is empty.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      <Card className="p-4 bg-white border-slate-200 space-y-3">
        <div className="flex flex-wrap gap-2">
          <select className="h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Delivery status">
            <option value="">All results</option>
            <option value="SENT">Accepted by mail server</option>
            <option value="SEND_FAILED">Failed</option>
            <option value="SMTP_NOT_CONFIGURED">Not sent (SMTP off)</option>
            <option value="SUPPRESSED_BY_PREFERENCE">Not sent (recipient opted out)</option>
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
                  <th className="py-2 px-2">From / Reply-To</th>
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
                    <td className="py-1.5 px-2 font-mono text-[10px]">
                      <div>{row.senderEmail}</div>
                      {row.replyToEmail && row.replyToEmail !== row.senderEmail && (
                        <div className="text-slate-500">Reply-To: {row.replyToEmail}</div>
                      )}
                    </td>
                    <td className="py-1.5 px-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${resultLabel(row).style}`}>{resultLabel(row).text}</span>
                      {row.providerResponse && row.deliveryStatus === 'SENT' && (
                        <p className="text-[10px] text-slate-400 mt-0.5 max-w-xs truncate" title={row.providerResponse}>{row.providerResponse}</p>
                      )}
                      {row.errorMessage && row.deliveryStatus !== 'SENT' && !row.resolvedByRetry && (
                        <p className="text-[10px] text-red-700 mt-0.5 max-w-xs">{row.errorMessage}</p>
                      )}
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
