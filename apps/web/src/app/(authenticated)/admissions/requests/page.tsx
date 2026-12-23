'use client';

import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import {
  AlertCircle,
  CheckCircle2,
  Inbox,
  Loader2,
  Mail,
  RefreshCw,
  Reply,
  Search,
  Send,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { extractApiError } from '@/lib/api-error';
import { showThenRefresh } from '@/lib/client-cache';
import { SCHOOL_EMAIL } from '@/lib/school-contact';
import { toast } from '@/lib/toast';

interface InboundReplyRecord {
  inboundKey: string;
  from: string;
  fromEmail: string;
  subject: string;
  textBody: string;
  messageId: string | null;
  inReplyTo: string | null;
  attachments: Array<{ filename: string; contentType: string; sizeBytes: number; blockedExecutable?: boolean }>;
  receivedAt: string;
  status: string;
}

interface InquiryReplyRecord {
  id: string;
  subject: string;
  message: string;
  sent: boolean;
  status: string;
  messageId: string | null;
  error: string | null;
  recipientEmail: string;
  replyToEmail: string;
  repliedByName: string;
  repliedAt: string;
}

interface ContactInquiry {
  referenceId: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
  /** Delivery of the inquiry to the school inbox: Delivered, PendingEmail or EmailDeliveryFailed. */
  deliveryStatus: string;
  destinationEmail: string;
  originalMessageId?: string | null;
  submittedAt: string;
  replies?: InquiryReplyRecord[];
  inboundReplies?: InboundReplyRecord[];
}

interface InboundReplyHeader {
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

const PAGE_SIZE = 20;

const DELIVERY_LABEL: Record<string, { label: string; cls: string }> = {
  Delivered: { label: 'In school inbox', cls: 'bg-emerald-50 text-emerald-800 border border-emerald-200' },
  PendingEmail: { label: 'Delivery pending', cls: 'bg-amber-50 text-amber-800 border border-amber-200' },
  EmailDeliveryFailed: { label: 'Not delivered to inbox', cls: 'bg-rose-50 text-rose-800 border border-rose-200' },
};

function replyHref(inq: ContactInquiry) {
  const subject = `Re: ${inq.subject} [${inq.referenceId}]`;
  return `mailto:${encodeURIComponent(inq.senderEmail)}?subject=${encodeURIComponent(subject)}`;
}

/**
 * Inquiries submitted through the public website contact form (GET /api/v1/admissions/inquiries,
 * searched and paginated on the server). Staff can reply directly in-app via SMTP
 * (POST /api/v1/admissions/inquiries/:referenceId/reply) from Mafed Academy with Reply-To set to
 * the official school mailbox, inspect recorded outbound reply attempts, and view matching inbound
 * replies discovered read-only via IMAP (GET /api/v1/admissions/inquiries/inbound-replies).
 */
export default function AdmissionsRequestsPage() {
  const [rows, setRows] = useState<ContactInquiry[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inboundHeaders, setInboundHeaders] = useState<InboundReplyHeader[]>([]);
  const [inboundError, setInboundError] = useState<string | null>(null);
  const [inboundLoading, setInboundLoading] = useState(false);

  const [openReplyRef, setOpenReplyRef] = useState<string | null>(null);
  const [replySubject, setReplySubject] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [sendingRef, setSendingRef] = useState<string | null>(null);
  const [retryingReplyId, setRetryingReplyId] = useState<string | null>(null);

  const listSeq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++listSeq.current; // a slower answer to an earlier search never replaces the current one
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ take: String(PAGE_SIZE), skip: String(skip) });
      if (appliedSearch) qs.set('q', appliedSearch);
      const res = await showThenRefresh<any>(
        `/api/v1/admissions/inquiries?${qs}`,
        (body) => {
          if (mine !== listSeq.current) return;
          const payload = body && typeof body === 'object' && 'data' in body && !('rows' in body) ? body.data : body;
          setRows(Array.isArray(payload?.rows) ? payload.rows : []);
          setTotal(Number(payload?.total) || 0);
          setLoading(false);
        },
        { fresh: true, fallbackError: 'Could not load inquiries.' },
      );
      if (!res.ok) throw new Error(res.error);
    } catch (e) {
      if (mine !== listSeq.current) return;
      setRows([]);
      setTotal(0);
      setError(e instanceof Error ? e.message : 'Could not load inquiries.');
    } finally {
      if (mine === listSeq.current) setLoading(false);
    }
  }, [appliedSearch, skip]);

  const loadInbound = useCallback(async (fresh = false) => {
    setInboundLoading(true);
    setInboundError(null);
    try {
      const qs = fresh ? 'limit=30&fresh=true' : 'limit=30';
      const res = await fetch(`/api/v1/admissions/inquiries/inbound-replies?${qs}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const body = await res.json().catch(() => null);
      const payload = body?.data ?? body;
      if (!res.ok || payload?.ok === false) {
        setInboundError(payload?.error || 'Could not read IMAP inbox.');
        setInboundHeaders([]);
        return;
      }
      setInboundHeaders(Array.isArray(payload?.messages) ? payload.messages : []);
    } catch (e) {
      setInboundError(e instanceof Error ? e.message : 'Could not read IMAP inbox.');
      setInboundHeaders([]);
    } finally {
      setInboundLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void loadInbound();
  }, [loadInbound]);
  useRealtimeSync(['admissions', 'registrar'], () => void load());

  const inboundByRef = useMemo(() => {
    const map = new Map<string, InboundReplyHeader[]>();
    for (const h of inboundHeaders) {
      if (!h.matchedRef) continue;
      const list = map.get(h.matchedRef) ?? [];
      list.push(h);
      map.set(h.matchedRef, list);
    }
    return map;
  }, [inboundHeaders]);

  const openComposer = (inq: ContactInquiry) => {
    setOpenReplyRef(inq.referenceId);
    setReplySubject(`Re: ${inq.subject} [${inq.referenceId}]`);
    setReplyMessage('');
  };

  const submitReply = async (inq: ContactInquiry) => {
    if (sendingRef) return;
    const msg = replyMessage.trim();
    if (msg.length < 5) {
      toast.error('Please write a reply of at least 5 characters.');
      return;
    }
    setSendingRef(inq.referenceId);
    try {
      const res = await fetch(`/api/v1/admissions/inquiries/${encodeURIComponent(inq.referenceId)}/reply`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: replySubject.trim(), message: msg }),
      });
      const body = await res.json().catch(() => null);
      const payload = body?.data ?? body;
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.message || body?.error?.message || 'Reply could not be sent.');
      }
      toast.success(`Reply accepted by mail server for ${inq.senderEmail}.`);
      setOpenReplyRef(null);
      setReplyMessage('');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Reply could not be sent.');
      await load();
    } finally {
      setSendingRef(null);
    }
  };

  const retryReply = async (inq: ContactInquiry, rep: InquiryReplyRecord) => {
    setRetryingReplyId(rep.id);
    try {
      const res = await fetch(
        `/api/v1/admissions/inquiries/${encodeURIComponent(inq.referenceId)}/replies/${encodeURIComponent(rep.id)}/retry`,
        { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' },
      );
      const body = await res.json().catch(() => null);
      const payload = body?.data ?? body;
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.message || body?.error?.message || 'Retry failed.');
      }
      toast.success(`Reply accepted by mail server for ${inq.senderEmail}.`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Retry failed.');
      await load();
    } finally {
      setRetryingReplyId(null);
    }
  };

  const pageEnd = Math.min(skip + PAGE_SIZE, total);

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Applicant Communications · COM-01
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">Website Inquiries</h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Messages sent through the school website contact form. Reply directly to the sender from{' '}
            <span className="font-mono font-semibold">{SCHOOL_EMAIL}</span> (SMTP outbound); matching
            visitor email replies are synced read-only from the school inbox (IMAP inbound).
          </p>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSkip(0);
            setAppliedSearch(search.trim());
          }}
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Reference, name, e-mail or subject"
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-64 focus:outline-none"
            />
          </div>
          <Button type="submit" className="text-xs h-8 px-3">
            Search
          </Button>
          <button
            type="button"
            onClick={() => {
              void load();
              void loadInbound(true);
            }}
            aria-label="Refresh"
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || inboundLoading ? 'animate-spin' : ''}`} />
          </button>
        </form>
      </div>

      {inboundError && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-center gap-2">
          <Inbox className="w-3.5 h-3.5 shrink-0 text-amber-700" />
          <span>Inbound IMAP reply check unavailable: {inboundError}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-900 flex items-center gap-3">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-4">
        {loading && rows.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-6">Loading inquiries…</p>
        ) : rows.length === 0 && !error ? (
          <p className="text-xs text-slate-400 text-center py-6">
            {appliedSearch ? `No inquiries match "${appliedSearch}".` : 'No website inquiries have been received.'}
          </p>
        ) : (
          rows.map((inq) => {
            const delivery = DELIVERY_LABEL[inq.deliveryStatus] ?? {
              label: inq.deliveryStatus || 'Unknown',
              cls: 'bg-slate-50 text-slate-600 border border-slate-200',
            };
            const isComposing = openReplyRef === inq.referenceId;
            const replies = inq.replies ?? [];
            const syncedInbound = inq.inboundReplies ?? [];
            const matchedInbound = inboundByRef.get(inq.referenceId.toUpperCase()) ?? [];
            const inboundCount = syncedInbound.length > 0 ? syncedInbound.length : matchedInbound.length;

            return (
              <Card key={inq.referenceId} className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2 py-0.5 rounded">
                        {inq.referenceId}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${delivery.cls}`}>{delivery.label}</span>
                      {replies.length > 0 && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                          {replies.length} {replies.length === 1 ? 'reply logged' : 'replies logged'}
                        </span>
                      )}
                      {inboundCount > 0 && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                          {inboundCount} visitor {inboundCount === 1 ? 'reply' : 'replies'}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">
                        {inq.submittedAt ? new Date(inq.submittedAt).toLocaleString() : ''}
                      </span>
                    </div>
                    <h3 className="text-base font-serif font-bold text-slate-900 mt-2">{inq.subject}</h3>
                    <span className="text-xs text-slate-500 block">
                      From: <strong>{inq.senderName}</strong> · <span className="font-mono">{inq.senderEmail}</span>
                    </span>
                  </div>
                  {inq.senderEmail && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        onClick={() => (isComposing ? setOpenReplyRef(null) : openComposer(inq))}
                        className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-4 h-8 text-xs font-bold"
                      >
                        {isComposing ? (
                          <>
                            <X className="w-3.5 h-3.5 mr-1.5" /> Close
                          </>
                        ) : (
                          <>
                            <Reply className="w-3.5 h-3.5 mr-1.5" /> Reply
                          </>
                        )}
                      </Button>
                      <a
                        href={replyHref(inq)}
                        className="inline-flex items-center gap-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl px-3 h-8 text-[11px] font-semibold"
                        title="Open draft in your desktop email client"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Mail app
                      </a>
                    </div>
                  )}
                </div>

                <p className="text-xs text-slate-600 bg-slate-50 p-4 rounded-2xl border border-slate-100 whitespace-pre-wrap">
                  {inq.message}
                </p>

                {replies.length > 0 && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Staff replies (outbound SMTP)
                    </p>
                    {replies.map((rep) => (
                      <div
                        key={rep.id}
                        className={`p-3 rounded-xl border text-xs space-y-1 ${rep.sent ? 'bg-emerald-50/40 border-emerald-200/80' : 'bg-rose-50/50 border-rose-200'
                          }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-slate-800">
                            {rep.repliedByName} → <span className="font-mono">{rep.recipientEmail}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 font-bold">
                            {rep.sent ? (
                              <span className="text-emerald-700 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Accepted by mail server
                              </span>
                            ) : (
                              <span className="text-rose-700 inline-flex items-center gap-1">
                                <AlertCircle className="w-3 h-3" /> Failed ({rep.status})
                              </span>
                            )}
                            <span className="text-slate-400 font-normal ml-1">
                              {rep.repliedAt ? new Date(rep.repliedAt).toLocaleString() : ''}
                            </span>
                          </span>
                        </div>
                        <p className="text-slate-700 whitespace-pre-wrap">{rep.message}</p>
                        {rep.error && !rep.sent && <p className="text-[11px] text-rose-700">{rep.error}</p>}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[10px] text-slate-500">
                            Reply-To: <span className="font-mono">{rep.replyToEmail}</span>
                            {rep.messageId ? ` · Message-ID: ${rep.messageId}` : ''}
                          </p>
                          {!rep.sent && (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={retryingReplyId === rep.id}
                              onClick={() => void retryReply(inq, rep)}
                              className="h-6 text-[10px] px-2 font-bold"
                            >
                              {retryingReplyId === rep.id ? (
                                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3 h-3 mr-1" />
                              )}
                              Retry reply
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {syncedInbound.length > 0 ? (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                      <Inbox className="w-3.5 h-3.5" /> Visitor replies received (synced inbound IMAP)
                    </p>
                    <div className="space-y-2">
                      {syncedInbound.map((m) => (
                        <div key={m.inboundKey} className="p-3 rounded-xl bg-indigo-50/40 border border-indigo-200/70 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-slate-900">
                              {m.from || m.fromEmail}
                            </span>
                            <span className="text-[10px] font-bold text-indigo-700">
                              RECEIVED · {m.receivedAt ? new Date(m.receivedAt).toLocaleString() : ''}
                            </span>
                          </div>
                          <p className="text-[11px] font-semibold text-slate-700">{m.subject}</p>
                          <p className="text-slate-700 whitespace-pre-wrap">{m.textBody || '(no plain-text body)'}</p>
                          {m.attachments?.length > 0 && (
                            <p className="text-[10px] text-slate-500">
                              Attachments (metadata only): {m.attachments.map((a) => `${a.filename}${a.blockedExecutable ? ' [blocked]' : ''}`).join(', ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : matchedInbound.length > 0 ? (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                      <Inbox className="w-3.5 h-3.5" /> Matching messages in school inbox (inbound IMAP · read-only)
                    </p>
                    <div className="space-y-1.5">
                      {matchedInbound.map((h) => (
                        <div key={`${h.seq}-${h.messageId}`} className="p-2.5 rounded-xl bg-indigo-50/40 border border-indigo-100 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <div>
                            <p className="font-semibold text-slate-900">{h.subject}</p>
                            <p className="text-slate-600">
                              From: <span className="font-mono">{h.from}</span>
                              {h.replyTo ? ` · Reply-To: ${h.replyTo}` : ''}
                            </p>
                          </div>
                          <span className="text-[10px] text-slate-500 shrink-0">{h.date}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {isComposing && (
                  <form
                    className="border-t border-slate-200 pt-4 space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submitReply(inq);
                    }}
                  >
                    <div className="text-[11px] text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
                      Sending to <span className="font-mono font-bold">{inq.senderEmail}</span> with{' '}
                      <span className="font-mono">From / Reply-To: {inq.destinationEmail || SCHOOL_EMAIL}</span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Subject</label>
                      <input
                        type="text"
                        value={replySubject}
                        onChange={(e) => setReplySubject(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0B1843]/20"
                        maxLength={180}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Message</label>
                      <textarea
                        value={replyMessage}
                        onChange={(e) => setReplyMessage(e.target.value)}
                        rows={4}
                        placeholder={`Write your reply to ${inq.senderName}…`}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0B1843]/20"
                        maxLength={5000}
                        required
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[10px] text-slate-500">
                        &quot;Accepted by mail server&quot; confirms SMTP submission; it does not confirm recipient inbox placement.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-8 text-xs"
                          disabled={sendingRef === inq.referenceId}
                          onClick={() => setOpenReplyRef(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          className="h-8 text-xs font-bold bg-[#0B1843] text-white hover:bg-[#0B1843]/90"
                          disabled={sendingRef !== null}
                        >
                          {sendingRef === inq.referenceId ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Sending…
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5 mr-1.5" /> Send Reply
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </form>
                )}
              </Card>
            );
          })
        )}
      </div>

      {total > 0 && (
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span>
            {skip + 1}–{pageEnd} of {total}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="text-[11px] h-7 px-2.5"
              disabled={loading || skip === 0}
              onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              className="text-[11px] h-7 px-2.5"
              disabled={loading || pageEnd >= total}
              onClick={() => setSkip(skip + PAGE_SIZE)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
