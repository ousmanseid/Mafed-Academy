'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Inbox,
  Loader2,
  Mail,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { showThenRefresh } from '@/lib/client-cache';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface LogRow {
  id: string;
  targetId?: string | null;
  templateType: string;
  recipientEmail: string;
  senderEmail: string;
  replyToEmail?: string;
  fromName?: string;
  subject: string;
  bodyPreview?: string;
  deliveryStatus: string;
  providerMessageId?: string | null;
  providerResponse?: string | null;
  errorMessage: string | null;
  retryable: boolean;
  sensitive?: boolean;
  failureKind?: 'transient' | 'permanent' | 'uncertain' | null;
  resolvedByRetry?: boolean;
  autoRetryPending?: boolean;
  retryAttempt?: number;
  totalAttempts?: number;
  bounceWarning?: { kind: string; code: string | null; reason: string; detectedAt: string } | null;
  createdAt: string;
}

interface OutboxRow {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  status: string;
  attempts: number;
  availableAt: string;
  createdAt: string;
  lastError: string | null;
  recipientPreview: string | null;
}

interface DeliveryDetail extends LogRow {
  timeline: Array<{
    id: string;
    action: string;
    deliveryStatus: string | null;
    errorMessage: string | null;
    providerResponse: string | null;
    providerMessageId: string | null;
    retryAttempt: number;
    createdAt: string;
  }>;
}

interface SyncedInboundRow {
  id: string;
  inboundKey: string;
  from: string;
  fromEmail: string;
  to: string;
  replyTo: string;
  subject: string;
  date: string;
  messageId: string | null;
  inReplyTo: string | null;
  matchedRef: string | null;
  kind: 'inquiry' | 'bounce' | 'internal' | 'unmatched';
  isBounce: boolean;
  isSelfCopy: boolean;
  textBody: string;
  attachments: Array<{ filename: string; contentType: string; sizeBytes: number; blockedExecutable?: boolean }>;
  truncated: boolean;
  status: string;
  syncedAt: string;
}

interface SettingsPayload {
  smtpConfigured: boolean;
  officialEmail: string;
  replyToEmail: string;
  fromName: string;
  sendingAccount: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecure: boolean | null;
  linkBaseUrl: string | null;
  warnings: string[];
  summary: { days: number; sent: number; failed: number; notConfigured: number } | null;
  imap: { configured: boolean; host: string | null; port: number | null; secure: boolean | null; account: string | null };
  worker?: {
    autoRetryEnabled: boolean;
    retryIntervalMs: number;
    retryRunning: boolean;
    outbox: { pending: number; processing: number; failed: number; published: number; deadLetter: number } | null;
    heartbeat: { lastBeatAt?: string; status?: string; deadLetterJobs?: number; smtpConfigured?: boolean } | null;
    recentBounces?: Array<{ recipientEmail: string; kind: string; code: string | null; reason: string; detectedAt: string }>;
  } | null;
  imapSync?: {
    autoSyncEnabled: boolean;
    syncIntervalMs: number;
    syncing: boolean;
    lastSyncedAt: string | null;
    lastStatus: string;
    lastError: string | null;
    importedTotal: number;
    lastBatchImported: number;
    lastBatchMatched: number;
  } | null;
}

interface CheckResult {
  ok: boolean;
  ms: number;
  host: string | null;
  port?: number | null;
  mailbox?: string;
  messageCount?: number | null;
  error?: string;
}

const STATUS_STYLE = {
  SENT: 'bg-emerald-100 text-emerald-800',
  SEND_FAILED: 'bg-red-100 text-red-800',
  SMTP_NOT_CONFIGURED: 'bg-amber-100 text-amber-900',
  SUPPRESSED_BY_PREFERENCE: 'bg-slate-100 text-slate-700',
} as const;

const INBOUND_KIND_STYLE: Record<string, { label: string; style: string }> = {
  inquiry: { label: 'Inquiry reply', style: 'bg-indigo-100 text-indigo-800' },
  bounce: { label: 'Bounce / Auto', style: 'bg-red-100 text-red-800' },
  internal: { label: 'Internal copy', style: 'bg-slate-100 text-slate-700' },
  unmatched: { label: 'Unmatched', style: 'bg-amber-100 text-amber-900' },
};

function resultLabel(row: LogRow): { text: string; style: string } {
  if (row.deliveryStatus === 'SENT') return { text: 'Accepted by mail server', style: STATUS_STYLE.SENT };
  if (row.deliveryStatus === 'SMTP_NOT_CONFIGURED') return { text: 'Not sent: SMTP off', style: STATUS_STYLE.SMTP_NOT_CONFIGURED };
  if (row.deliveryStatus === 'SUPPRESSED_BY_PREFERENCE') return { text: 'Not sent: opted out', style: STATUS_STYLE.SUPPRESSED_BY_PREFERENCE };
  if (row.resolvedByRetry) return { text: 'Failed, then accepted on retry', style: 'bg-emerald-50 text-emerald-700' };
  if (row.autoRetryPending) return { text: `Retrying automatically (attempt ${(row.retryAttempt ?? 0) + 1})`, style: 'bg-amber-100 text-amber-900' };
  if (row.failureKind === 'uncertain') return { text: 'Failed: uncertain', style: STATUS_STYLE.SEND_FAILED };
  return { text: 'Failed', style: STATUS_STYLE.SEND_FAILED };
}

export default function EmailDeliveryPage() {
  const [tab, setTab] = useState<'outgoing' | 'incoming' | 'outbox'>('outgoing');
  const [settings, setSettings] = useState<SettingsPayload | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  // Outbox state
  const [obItems, setObItems] = useState<OutboxRow[]>([]);
  const [obTotal, setObTotal] = useState(0);
  const [obPage, setObPage] = useState(1);
  const [obTotalPages, setObTotalPages] = useState(1);
  const [obStatus, setObStatus] = useState('all');
  const [obLoading, setObLoading] = useState(false);

  // Outgoing state
  const [outItems, setOutItems] = useState<LogRow[]>([]);
  const [outTotal, setOutTotal] = useState(0);
  const [outPage, setOutPage] = useState(1);
  const [outTotalPages, setOutTotalPages] = useState(1);
  const [status, setStatus] = useState('');
  const [templateType, setTemplateType] = useState('');
  const [search, setSearch] = useState('');
  const [outLoading, setOutLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DeliveryDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Incoming synced state
  const [inItems, setInItems] = useState<SyncedInboundRow[]>([]);
  const [inTotal, setInTotal] = useState(0);
  const [inPage, setInPage] = useState(1);
  const [inTotalPages, setInTotalPages] = useState(1);
  const [inKind, setInKind] = useState('all');
  const [inSearch, setInSearch] = useState('');
  const [inLoading, setInLoading] = useState(false);
  const [selectedInbound, setSelectedInbound] = useState<SyncedInboundRow | null>(null);

  // Diagnostics & test send
  const [testRecipient, setTestRecipient] = useState('');
  const [checking, setChecking] = useState<'verify' | 'test' | 'retry' | 'imap' | 'sync' | null>(null);
  const [smtpCheck, setSmtpCheck] = useState<CheckResult | null>(null);
  const [imapCheck, setImapCheck] = useState<CheckResult | null>(null);

  const loadSettings = useCallback(async () => {
    try {
      const res = await showThenRefresh<any>(
        '/api/v1/superadmin/email-settings',
        (body) => {
          const s = (body?.data ?? body) as SettingsPayload;
          setSettings(s);
          setSettingsError(null);
          setTestRecipient((prev) => prev || s.officialEmail || '');
        },
        { fresh: true, fallbackError: 'Unable to load email settings (Super Admin access required).' },
      );
      if (!res.ok) setSettingsError(res.error);
    } catch (err) {
      setSettingsError((err as Error).message);
    }
  }, []);

  const outgoingSeq = useRef(0);
  const loadOutgoing = useCallback(async () => {
    const mine = ++outgoingSeq.current;
    setOutLoading(true);
    try {
      const q = new URLSearchParams({
        page: String(outPage),
        pageSize: '25',
        ...(status ? { status } : {}),
        ...(templateType.trim() ? { templateType: templateType.trim() } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      const res = await showThenRefresh<any>(
        `/api/v1/superadmin/email-settings/deliveries?${q.toString()}`,
        (body) => {
          if (mine !== outgoingSeq.current) return;
          const d = body?.data ?? body;
          setOutItems(d?.items ?? []);
          setOutTotal(Number(d?.total ?? 0));
          setOutTotalPages(Number(d?.totalPages ?? 1));
          setOutLoading(false);
        },
        { fresh: true, fallbackError: 'Could not load outgoing emails.' },
      );
      if (mine !== outgoingSeq.current) return;
      if (!res.ok && res.status === 403) {
        // Fallback read-only view for Administrator if Super Admin settings endpoint is restricted.
        const fallback = await fetch(
          `/api/v1/superadmin/emails?${new URLSearchParams({ limit: '50', ...(status && status !== 'RETRYING' ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}) }).toString()}`,
          { cache: 'no-store', credentials: 'include' },
        );
        const fbBody = await fallback.json().catch(() => null);
        if (!fallback.ok) throw new Error(fbBody?.error?.message || 'Could not load email delivery log.');
        const fbData = fbBody?.data ?? fbBody;
        setOutItems(fbData?.logs ?? []);
        setOutTotal((fbData?.logs ?? []).length);
        setOutTotalPages(1);
        return;
      }
      if (!res.ok) throw new Error(res.error);
    } catch (err) {
      if (mine === outgoingSeq.current) toast.error((err as Error).message, { id: 'superadmin-email-log-load' });
    } finally {
      if (mine === outgoingSeq.current) setOutLoading(false);
    }
  }, [outPage, status, templateType, search]);

  const loadIncoming = useCallback(async () => {
    setInLoading(true);
    try {
      const q = new URLSearchParams({
        page: String(inPage),
        pageSize: '25',
        ...(inKind !== 'all' ? { kind: inKind } : {}),
        ...(inSearch.trim() ? { search: inSearch.trim() } : {}),
      });
      const res = await fetch(`/api/v1/superadmin/email-settings/synced-inbox?${q.toString()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || 'Could not load incoming emails.');
      const d = body?.data ?? body;
      setInItems(d?.items ?? []);
      setInTotal(Number(d?.total ?? 0));
      setInTotalPages(Number(d?.totalPages ?? 1));
    } catch (err) {
      toast.error((err as Error).message, { id: 'superadmin-inbound-load' });
    } finally {
      setInLoading(false);
    }
  }, [inPage, inKind, inSearch]);

  const loadOutbox = useCallback(async () => {
    setObLoading(true);
    try {
      const q = new URLSearchParams({ page: String(obPage), pageSize: '25', status: obStatus });
      const res = await fetch(`/api/v1/superadmin/email-settings/outbox?${q.toString()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || 'Could not load outbox events.');
      const d = body?.data ?? body;
      setObItems(d?.items ?? []);
      setObTotal(Number(d?.total ?? 0));
      setObTotalPages(Number(d?.totalPages ?? 1));
    } catch (err) {
      toast.error((err as Error).message, { id: 'superadmin-outbox-load' });
    } finally {
      setObLoading(false);
    }
  }, [obPage, obStatus]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const initialOutgoingLoadedRef = useRef(false);
  useEffect(() => {
    if (!initialOutgoingLoadedRef.current) {
      initialOutgoingLoadedRef.current = true;
      void loadOutgoing();
      return;
    }
    const t = setTimeout(() => void loadOutgoing(), 250);
    return () => clearTimeout(t);
  }, [loadOutgoing]);

  useEffect(() => {
    if (tab !== 'incoming') return;
    const t = setTimeout(() => void loadIncoming(), 200);
    return () => clearTimeout(t);
  }, [tab, loadIncoming]);

  useEffect(() => {
    if (tab !== 'outbox') return;
    const t = setTimeout(() => void loadOutbox(), 200);
    return () => clearTimeout(t);
  }, [tab, loadOutbox]);

  useRealtimeSync(['admin'], () => {
    void loadSettings();
    if (tab === 'outgoing') void loadOutgoing();
    else if (tab === 'incoming') void loadIncoming();
    else void loadOutbox();
  });

  const requeueOutbox = async (row: OutboxRow) => {
    setBusyId(row.id);
    try {
      const json = await post(`outbox/${row.id}/retry`);
      if (!json?.success) throw new Error(json?.error || 'Could not requeue outbox event.');
      toast.success(`Outbox event ${row.eventType} requeued to Pending.`);
      await Promise.all([loadOutbox(), loadSettings()]);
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
    if (!res.ok) throw new Error(json?.error?.message || json?.message || 'The request failed.');
    return json?.data ?? json;
  };

  const openDetail = async (row: LogRow) => {
    setDetail({ ...row, timeline: [] });
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/v1/superadmin/email-settings/deliveries/${row.id}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json) setDetail((json.data ?? json) as DeliveryDetail);
    } finally {
      setDetailLoading(false);
    }
  };

  const retry = async (row: LogRow) => {
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/v1/superadmin/emails/${row.id}/retry`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const body = await res.json().catch(() => null);
      const result = body?.data ?? body;
      if (!res.ok || !result?.sent) throw new Error(result?.error || body?.error?.message || 'The email was not accepted.');
      toast.success(`Accepted on retry for ${row.recipientEmail}.`);
      await Promise.all([loadOutgoing(), loadSettings()]);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const verify = async () => {
    setChecking('verify');
    try {
      const result = (await post('verify')) as CheckResult;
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
      const result = (await post('verify-imap')) as CheckResult;
      setImapCheck(result);
      if (result.ok) toast.success(`IMAP connected to ${result.host}:${result.port} (${result.messageCount ?? 0} messages, read-only).`);
      else toast.error(`IMAP check failed: ${result.error}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setChecking(null);
    }
  };

  const syncInboxNow = async () => {
    setChecking('sync');
    try {
      const result = await post('sync-inbox');
      if (!result?.ok) {
        toast.error(result?.error || 'Incoming sync failed.');
      } else {
        toast.success(
          `Synced INBOX: ${result.imported} new message(s), ${result.matchedInquiries} inquiry reply(ies) matched, ${result.bounces} bounce(s).`,
        );
      }
      await Promise.all([loadSettings(), tab === 'incoming' ? loadIncoming() : Promise.resolve()]);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setChecking(null);
    }
  };

  const sendTest = async () => {
    const dest = testRecipient.trim();
    if (!dest || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dest)) {
      toast.error('Enter a valid destination email address.');
      return;
    }
    setChecking('test');
    try {
      const result = await post('test', { to: dest });
      if (!result?.sent) throw new Error(result?.error || 'Test email was not accepted by SMTP.');
      toast.success(
        result.duplicatePrevented
          ? `A test email was already submitted to ${dest} moments ago.`
          : `Test email accepted by mail server for ${dest}. Check that inbox to confirm receipt.`,
      );
      await Promise.all([loadOutgoing(), loadSettings()]);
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
        result?.attempted
          ? `${result.sent} of ${result.attempted} waiting email(s) accepted on retry.`
          : 'No temporarily failed emails are waiting for retry.',
      );
      await Promise.all([loadOutgoing(), loadSettings()]);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setChecking(null);
    }
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-amber-700 uppercase tracking-wider mb-1">
              <Mail className="w-4 h-4" /> Super Admin Email Management · Two-Way SMTP &amp; IMAP
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900">Email settings, delivery log &amp; inbox sync</h1>
            <p className="text-xs text-slate-500 mt-1 max-w-3xl">
              <strong>SMTP sends</strong> outgoing messages; <strong>IMAP receives</strong> incoming messages and replies read-only.
              &quot;Accepted by mail server&quot; confirms SMTP submission, not external inbox placement.
              Passwords, tokens, and SMTP secrets are never stored or displayed here.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button variant="outline" disabled={checking !== null} onClick={() => void verify()} className="h-8 text-xs font-bold">
            {checking === 'verify' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <PlugZap className="w-3.5 h-3.5 mr-1" />} Check SMTP
          </Button>
          <Button variant="outline" disabled={checking !== null} onClick={() => void verifyImap()} className="h-8 text-xs font-bold">
            {checking === 'imap' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Inbox className="w-3.5 h-3.5 mr-1" />} Check IMAP
          </Button>
          <Button variant="outline" disabled={checking !== null || !settings?.imap?.configured} onClick={() => void syncInboxNow()} className="h-8 text-xs font-bold">
            {checking === 'sync' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />} Sync inbox now
          </Button>
          <Button variant="outline" disabled={checking !== null || !settings?.smtpConfigured} onClick={() => void retryNow()} className="h-8 text-xs font-bold">
            {checking === 'retry' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5 mr-1" />} Retry waiting emails
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
          <Input
            type="email"
            value={testRecipient}
            onChange={(e) => setTestRecipient(e.target.value)}
            placeholder="Recipient for controlled test email"
            aria-label="Controlled test email recipient"
            className="h-8 text-xs max-w-xs"
          />
          <Button variant="outline" disabled={checking !== null || !settings?.smtpConfigured} onClick={() => void sendTest()} className="h-8 text-xs font-bold">
            {checking === 'test' ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Send className="w-3.5 h-3.5 mr-1" />} Send controlled test email
          </Button>
          {smtpCheck && (
            <span role="status" className={`inline-flex items-center gap-1 text-xs font-semibold ${smtpCheck.ok ? 'text-emerald-700' : 'text-red-700'}`}>
              {smtpCheck.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              {smtpCheck.ok ? `SMTP ok (${smtpCheck.ms} ms)` : smtpCheck.error}
            </span>
          )}
          {imapCheck && (
            <span role="status" className={`inline-flex items-center gap-1 text-xs font-semibold ${imapCheck.ok ? 'text-emerald-700' : 'text-red-700'}`}>
              {imapCheck.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              {imapCheck.ok ? `IMAP ok (${imapCheck.messageCount ?? 0} msgs, ${imapCheck.ms} ms)` : imapCheck.error}
            </span>
          )}
        </div>
      </div>

      {settingsError && (
        <div role="alert" className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {settingsError}
        </div>
      )}

      {settings && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Card className="p-4 bg-white border-slate-200 text-xs space-y-1.5">
            <p className="text-[10px] uppercase font-bold text-slate-500">SMTP Outbound</p>
            <p className="font-mono font-bold text-slate-900">{settings.officialEmail}</p>
            <p className="text-slate-600">Account: <span className="font-mono">{settings.sendingAccount ?? 'not configured'}</span> · {settings.smtpHost ?? '—'}:{settings.smtpPort ?? '—'} ({settings.smtpSecure ? 'TLS' : 'STARTTLS'})</p>
            <p className="text-slate-600">Reply-To: <span className="font-mono">{settings.replyToEmail}</span></p>
            <p className="text-slate-600">Links base: <span className="font-mono">{settings.linkBaseUrl}</span></p>
            <p className="pt-1">
              <span className="font-bold text-emerald-700">{settings.summary?.sent ?? 0} accepted</span> ·{' '}
              <span className="font-bold text-red-700">{settings.summary?.failed ?? 0} failed</span> ·{' '}
              <span className="font-bold text-amber-700">{settings.summary?.notConfigured ?? 0} off</span>{' '}
              <span className="text-slate-400">({settings.summary?.days ?? 7}d)</span>
            </p>
          </Card>

          <Card className="p-4 bg-white border-slate-200 text-xs space-y-1.5">
            <p className="text-[10px] uppercase font-bold text-indigo-700 flex items-center gap-1"><Inbox className="w-3.5 h-3.5" /> IMAP Sync (Read-Only)</p>
            <p className="text-slate-900 font-semibold">
              {settings.imap.configured ? `${settings.imap.account} (${settings.imap.host}:${settings.imap.port})` : 'Not configured'}
            </p>
            <p className="text-slate-600">
              Auto-sync: <strong>{settings.imapSync?.autoSyncEnabled ? `Every ${Math.round((settings.imapSync.syncIntervalMs || 60000) / 1000)}s` : 'Off'}</strong> · Status:{' '}
              <span className={settings.imapSync?.lastStatus === 'error' ? 'text-red-700 font-bold' : 'text-emerald-700 font-bold'}>
                {settings.imapSync?.lastStatus ?? 'idle'}
              </span>
            </p>
            <p className="text-slate-600">Last sync: {settings.imapSync?.lastSyncedAt ? new Date(settings.imapSync.lastSyncedAt).toLocaleString() : 'Never yet'}</p>
            <p className="text-slate-600">Imported total: <strong>{settings.imapSync?.importedTotal ?? 0}</strong></p>
            {settings.imapSync?.lastError && <p className="text-red-700">{settings.imapSync.lastError}</p>}
          </Card>

          <Card className="p-4 bg-white border-slate-200 text-xs space-y-1.5">
            <p className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1"><Activity className="w-3.5 h-3.5" /> Worker &amp; Outbox Queue</p>
            <p className="text-slate-600">
              Auto-retry: <strong>{settings.worker?.autoRetryEnabled ? `Every ${Math.round((settings.worker.retryIntervalMs || 120000) / 1000)}s` : 'Off'}</strong>
              {settings.worker?.retryRunning ? ' (running now)' : ''}
            </p>
            {settings.worker?.outbox ? (
              <p className="text-slate-700">
                Pending: <strong>{settings.worker.outbox.pending}</strong> · Processing: <strong>{settings.worker.outbox.processing}</strong> · Failed: <strong className="text-amber-700">{settings.worker.outbox.failed}</strong> · DeadLetter: <strong className="text-red-700">{settings.worker.outbox.deadLetter}</strong>
              </p>
            ) : (
              <p className="text-slate-400">Outbox metrics unavailable</p>
            )}
            <p className="text-slate-600">
              Worker heartbeat:{' '}
              {settings.worker?.heartbeat?.lastBeatAt
                ? new Date(settings.worker.heartbeat.lastBeatAt).toLocaleString()
                : 'No recent heartbeat'}
            </p>
          </Card>
        </div>
      )}

      {(settings?.warnings?.length ?? 0) > 0 && (
        <div role="alert" className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-1">
          {settings!.warnings.map((w) => (
            <p key={w} className="flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {w}
            </p>
          ))}
        </div>
      )}

      {(settings?.worker?.recentBounces?.length ?? 0) > 0 && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-900 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" /> Gmail reported delivery bounce/delay notices for these recipient(s):
          </p>
          {settings!.worker!.recentBounces!.map((b) => (
            <p key={`${b.recipientEmail}-${b.detectedAt}`} className="font-mono text-[11px]">
              {b.recipientEmail}: {b.code || b.kind} — {b.reason}
            </p>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('outgoing')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors ${tab === 'outgoing' ? 'border-[#0B1843] text-[#0B1843]' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Outgoing deliveries ({outTotal})
        </button>
        <button
          type="button"
          onClick={() => setTab('incoming')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors ${tab === 'incoming' ? 'border-[#0B1843] text-[#0B1843]' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Incoming synced inbox ({settings?.imapSync?.importedTotal ?? inTotal})
        </button>
        <button
          type="button"
          onClick={() => setTab('outbox')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors ${tab === 'outbox' ? 'border-[#0B1843] text-[#0B1843]' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Outbox &amp; Dead-Letter ({(settings?.worker?.outbox?.pending ?? 0) + (settings?.worker?.outbox?.failed ?? 0) + (settings?.worker?.outbox?.deadLetter ?? 0)} open)
        </button>
      </div>

      {tab === 'outgoing' ? (
        <Card className="p-4 bg-white border-slate-200 space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              className="h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setOutPage(1); }}
              aria-label="Delivery status"
            >
              <option value="">All results</option>
              <option value="SENT">Accepted by mail server</option>
              <option value="RETRYING">Retrying (transient failures)</option>
              <option value="SEND_FAILED">Failed</option>
              <option value="SMTP_NOT_CONFIGURED">Not sent (SMTP off)</option>
              <option value="SUPPRESSED_BY_PREFERENCE">Not sent (opted out)</option>
            </select>
            <Input
              value={templateType}
              onChange={(e) => { setTemplateType(e.target.value); setOutPage(1); }}
              placeholder="Filter template (e.g. PAYMENT_RECEIPT)"
              className="max-w-[240px] h-9 text-xs"
              aria-label="Template filter"
            />
            <Input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setOutPage(1); }}
              placeholder="Search recipient, subject, ref or error"
              className="max-w-xs h-9 text-xs"
              aria-label="Search outgoing emails"
            />
          </div>

          {outLoading && outItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading outgoing deliveries…
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs" data-testid="email-log">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-2">When</th>
                      <th className="py-2 px-2">Recipient</th>
                      <th className="py-2 px-2">Subject / template</th>
                      <th className="py-2 px-2">Result</th>
                      <th className="py-2 px-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {outItems.map((row) => (
                      <tr key={row.id}>
                        <td className="py-1.5 px-2 whitespace-nowrap text-slate-600">{new Date(row.createdAt).toLocaleString()}</td>
                        <td className="py-1.5 px-2 font-mono">{row.recipientEmail}</td>
                        <td className="py-1.5 px-2">
                          <p className="font-semibold text-slate-900">{row.subject}</p>
                          <p className="text-[10px] text-slate-500">{row.templateType}</p>
                        </td>
                        <td className="py-1.5 px-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${resultLabel(row).style}`}>{resultLabel(row).text}</span>
                          {row.bounceWarning && (
                            <p className="text-[10px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mt-0.5 max-w-xs" title={row.bounceWarning.reason}>
                              Gmail {row.bounceWarning.kind === 'temporary_delay' ? 'delay' : 'bounce'}{row.bounceWarning.code ? ` (${row.bounceWarning.code})` : ''}: {row.bounceWarning.reason}
                            </p>
                          )}
                          {row.errorMessage && row.deliveryStatus !== 'SENT' && !row.resolvedByRetry && (
                            <p className="text-[10px] text-red-700 mt-0.5 max-w-xs truncate" title={row.errorMessage}>{row.errorMessage}</p>
                          )}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap flex items-center gap-1.5">
                          <Button variant="outline" onClick={() => void openDetail(row)} className="h-7 text-[10px] font-bold">
                            <Eye className="w-3 h-3 mr-1" /> Details
                          </Button>
                          {row.deliveryStatus !== 'SENT' && row.retryable && (
                            <Button variant="outline" disabled={busyId === row.id} onClick={() => void retry(row)} className="h-7 text-[10px] font-bold">
                              {busyId === row.id ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <RotateCcw className="w-3 h-3 mr-1" />} Retry
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {outItems.length === 0 && (
                      <tr><td colSpan={5} className="py-6 text-center text-slate-500">No outgoing emails match.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
                <span>Page {outPage} of {outTotalPages} ({outTotal} total)</span>
                <div className="flex gap-2">
                  <Button variant="outline" disabled={outPage <= 1} onClick={() => setOutPage((p) => p - 1)} className="h-7 text-xs">Previous</Button>
                  <Button variant="outline" disabled={outPage >= outTotalPages} onClick={() => setOutPage((p) => p + 1)} className="h-7 text-xs">Next</Button>
                </div>
              </div>
            </>
          )}
        </Card>
      ) : tab === 'incoming' ? (
        <Card className="p-4 bg-white border-slate-200 space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              className="h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
              value={inKind}
              onChange={(e) => { setInKind(e.target.value); setInPage(1); }}
              aria-label="Inbound classification"
            >
              <option value="all">All incoming mail</option>
              <option value="inquiry">Inquiry replies</option>
              <option value="bounce">Bounces &amp; auto-replies</option>
              <option value="unmatched">Unmatched</option>
              <option value="internal">Internal self-copies</option>
            </select>
            <Input
              value={inSearch}
              onChange={(e) => { setInSearch(e.target.value); setInPage(1); }}
              placeholder="Search sender, subject, ref or body"
              className="max-w-xs h-9 text-xs"
              aria-label="Search incoming emails"
            />
          </div>

          {inLoading && inItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading synced incoming messages…
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-2">Date</th>
                      <th className="py-2 px-2">From</th>
                      <th className="py-2 px-2">Subject</th>
                      <th className="py-2 px-2">Ref / Type</th>
                      <th className="py-2 px-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inItems.map((m) => {
                      const badge = INBOUND_KIND_STYLE[m.kind] || INBOUND_KIND_STYLE.unmatched!;
                      return (
                        <tr key={m.id}>
                          <td className="py-1.5 px-2 whitespace-nowrap text-slate-600">{new Date(m.date).toLocaleString()}</td>
                          <td className="py-1.5 px-2 font-mono text-[11px]">{m.fromEmail || m.from}</td>
                          <td className="py-1.5 px-2 font-semibold text-slate-900">{m.subject}</td>
                          <td className="py-1.5 px-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${badge.style}`}>{badge.label}</span>
                            {m.matchedRef && <span className="ml-1.5 font-mono text-[10px] text-indigo-700">{m.matchedRef}</span>}
                          </td>
                          <td className="py-1.5 px-2">
                            <Button variant="outline" onClick={() => setSelectedInbound(m)} className="h-7 text-[10px] font-bold">
                              <Eye className="w-3 h-3 mr-1" /> Read
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                    {inItems.length === 0 && (
                      <tr><td colSpan={5} className="py-6 text-center text-slate-500">No synced incoming messages yet. Click &quot;Sync inbox now&quot; above.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
                <span>Page {inPage} of {inTotalPages} ({inTotal} total)</span>
                <div className="flex gap-2">
                  <Button variant="outline" disabled={inPage <= 1} onClick={() => setInPage((p) => p - 1)} className="h-7 text-xs">Previous</Button>
                  <Button variant="outline" disabled={inPage >= inTotalPages} onClick={() => setInPage((p) => p + 1)} className="h-7 text-xs">Next</Button>
                </div>
              </div>
            </>
          )}
        </Card>
      ) : (
        <Card className="p-4 bg-white border-slate-200 space-y-3">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <select
              className="h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
              value={obStatus}
              onChange={(e) => { setObStatus(e.target.value); setObPage(1); }}
              aria-label="Outbox event status"
            >
              <option value="all">All outbox statuses</option>
              <option value="DeadLetter">DeadLetter</option>
              <option value="Failed">Failed</option>
              <option value="Pending">Pending</option>
              <option value="Processing">Processing</option>
              <option value="Published">Published</option>
            </select>
            <Button variant="outline" onClick={() => void loadOutbox()} className="h-8 text-xs font-bold">
              <RefreshCw className="w-3.5 h-3.5 mr-1" /> Refresh outbox
            </Button>
          </div>
          {obLoading && obItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading outbox queue…
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-2">Created</th>
                      <th className="py-2 px-2">Event / Aggregate</th>
                      <th className="py-2 px-2">Status / Attempts</th>
                      <th className="py-2 px-2">Error / Recipient</th>
                      <th className="py-2 px-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {obItems.map((ob) => (
                      <tr key={ob.id}>
                        <td className="py-1.5 px-2 whitespace-nowrap text-slate-600">{new Date(ob.createdAt).toLocaleString()}</td>
                        <td className="py-1.5 px-2">
                          <p className="font-mono font-bold text-slate-900">{ob.eventType}</p>
                          <p className="text-[10px] text-slate-500 font-mono">{ob.aggregateType}:{ob.aggregateId.slice(0, 12)}</p>
                        </td>
                        <td className="py-1.5 px-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${ob.status === 'Published' ? 'bg-emerald-100 text-emerald-800' : ob.status === 'DeadLetter' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}>
                            {ob.status}
                          </span>
                          <span className="ml-1.5 text-[10px] text-slate-500">attempts: {ob.attempts}</span>
                        </td>
                        <td className="py-1.5 px-2 text-[11px]">
                          {ob.recipientPreview && <p className="font-mono text-slate-700">{ob.recipientPreview}</p>}
                          {ob.lastError && <p className="text-red-700 max-w-xs truncate" title={ob.lastError}>{ob.lastError}</p>}
                        </td>
                        <td className="py-1.5 px-2">
                          {ob.status !== 'Published' && (
                            <Button variant="outline" disabled={busyId === ob.id} onClick={() => void requeueOutbox(ob)} className="h-7 text-[10px] font-bold">
                              {busyId === ob.id ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <RotateCcw className="w-3 h-3 mr-1" />} Requeue
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {obItems.length === 0 && (
                      <tr><td colSpan={5} className="py-6 text-center text-slate-500">No outbox events match this filter.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
                <span>Page {obPage} of {obTotalPages} ({obTotal} total)</span>
                <div className="flex gap-2">
                  <Button variant="outline" disabled={obPage <= 1} onClick={() => setObPage((p) => p - 1)} className="h-7 text-xs">Previous</Button>
                  <Button variant="outline" disabled={obPage >= obTotalPages} onClick={() => setObPage((p) => p + 1)} className="h-7 text-xs">Next</Button>
                </div>
              </div>
            </>
          )}
        </Card>
      )}

      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <Card className="w-full max-w-2xl bg-white p-5 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-500">{detail.templateType}</p>
                <h2 className="text-base font-bold text-slate-900">{detail.subject}</h2>
              </div>
              <Button variant="outline" onClick={() => setDetail(null)} className="h-7 w-7 p-0" aria-label="Close details"><X className="w-4 h-4" /></Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-lg">
              <div><strong>Recipient:</strong> <span className="font-mono">{detail.recipientEmail}</span></div>
              <div><strong>Sender:</strong> <span className="font-mono">{detail.senderEmail}</span></div>
              <div><strong>Reply-To:</strong> <span className="font-mono">{detail.replyToEmail}</span></div>
              <div><strong>Result:</strong> {resultLabel(detail).text}</div>
              <div className="sm:col-span-2"><strong>Message-ID:</strong> <span className="font-mono text-[11px]">{detail.providerMessageId ?? '—'}</span></div>
              {detail.providerResponse && <div className="sm:col-span-2"><strong>Provider response:</strong> <span className="font-mono text-[11px]">{detail.providerResponse}</span></div>}
              {detail.errorMessage && <div className="sm:col-span-2 text-red-700"><strong>Error:</strong> {detail.errorMessage}</div>}
            </div>
            <div className="text-xs">
              <p className="font-bold text-slate-700 mb-1">Content preview</p>
              <pre className="whitespace-pre-wrap bg-slate-50 border border-slate-200 rounded-lg p-3 text-[11px] font-sans text-slate-800">{detail.bodyPreview || '(empty)'}</pre>
            </div>
            {detailLoading ? (
              <p className="text-xs text-slate-500 flex items-center gap-1"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading retry history…</p>
            ) : detail.timeline?.length > 0 && (
              <div className="text-xs space-y-1">
                <p className="font-bold text-slate-700">Attempt timeline</p>
                {detail.timeline.map((t) => (
                  <div key={t.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-1 text-[11px]">
                    <span><strong>{t.action}</strong> {t.deliveryStatus ? `(${t.deliveryStatus})` : ''}</span>
                    <span className="text-slate-500">{new Date(t.createdAt).toLocaleString()}</span>
                    {t.errorMessage && <span className="w-full text-red-700">{t.errorMessage}</span>}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {selectedInbound && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <Card className="w-full max-w-2xl bg-white p-5 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase font-bold text-indigo-700">{selectedInbound.matchedRef || selectedInbound.kind}</p>
                <h2 className="text-base font-bold text-slate-900">{selectedInbound.subject}</h2>
              </div>
              <Button variant="outline" onClick={() => setSelectedInbound(null)} className="h-7 w-7 p-0" aria-label="Close message"><X className="w-4 h-4" /></Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-lg">
              <div><strong>From:</strong> <span className="font-mono text-[11px]">{selectedInbound.from}</span></div>
              <div><strong>Date:</strong> {new Date(selectedInbound.date).toLocaleString()}</div>
              <div><strong>To:</strong> <span className="font-mono text-[11px]">{selectedInbound.to}</span></div>
              <div><strong>Reply-To:</strong> <span className="font-mono text-[11px]">{selectedInbound.replyTo || '—'}</span></div>
              {selectedInbound.inReplyTo && <div className="sm:col-span-2"><strong>In-Reply-To:</strong> <span className="font-mono text-[11px]">{selectedInbound.inReplyTo}</span></div>}
            </div>
            <div className="text-xs">
              <p className="font-bold text-slate-700 mb-1">Sanitized message text</p>
              <pre className="whitespace-pre-wrap bg-slate-50 border border-slate-200 rounded-lg p-3 text-[12px] font-sans text-slate-800">{selectedInbound.textBody || '(no text content)'}</pre>
              {selectedInbound.truncated && <p className="text-[11px] text-amber-700 mt-1">Message exceeded the 256 KB safety limit and was truncated.</p>}
            </div>
            {selectedInbound.attachments.length > 0 && (
              <div className="text-xs">
                <p className="font-bold text-slate-700 mb-1">Attachments (metadata only)</p>
                <ul className="space-y-1">
                  {selectedInbound.attachments.map((a, idx) => (
                    <li key={`${a.filename}-${idx}`} className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                      <span className="font-mono text-[11px]">{a.filename} ({a.contentType})</span>
                      <span className={a.blockedExecutable ? 'text-red-700 font-bold text-[10px]' : 'text-slate-500 text-[10px]'}>
                        {a.blockedExecutable ? 'Blocked executable type' : `${Math.round(a.sizeBytes / 1024)} KB`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
