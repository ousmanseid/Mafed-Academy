'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { Mail, RefreshCw, Search, AlertCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { extractApiError } from '@/lib/api-error';

interface ContactInquiry {
  referenceId: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
  /** Delivery of the inquiry to the school inbox: Delivered, PendingEmail or EmailDeliveryFailed. */
  deliveryStatus: string;
  destinationEmail: string;
  submittedAt: string;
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
 * searched and paginated on the server). Each inquiry is also e-mailed to the school inbox with
 * reply-to set to the sender; replies are written by e-mail, so "Reply by e-mail" opens a message
 * to the sender in the officer's mail client. This page does not record replies.
 */
export default function AdmissionsRequestsPage() {
  const [rows, setRows] = useState<ContactInquiry[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ take: String(PAGE_SIZE), skip: String(skip) });
      if (appliedSearch) qs.set('q', appliedSearch);
      const res = await fetch(`/api/v1/admissions/inquiries?${qs}`, { credentials: 'include', cache: 'no-store' });
      if (!res.ok) throw new Error(await extractApiError(res, 'Could not load inquiries.'));
      const body = await res.json().catch(() => null);
      const payload = body && typeof body === 'object' && 'data' in body && !('rows' in body) ? body.data : body;
      setRows(Array.isArray(payload?.rows) ? payload.rows : []);
      setTotal(Number(payload?.total) || 0);
    } catch (e) {
      setRows([]);
      setTotal(0);
      setError(e instanceof Error ? e.message : 'Could not load inquiries.');
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, skip]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['admissions', 'registrar'], () => void load());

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
            Messages sent through the school website contact form. Each one is also delivered to the school inbox; reply
            by e-mail.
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
            onClick={() => void load()}
            aria-label="Refresh"
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </form>
      </div>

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
            return (
              <Card key={inq.referenceId} className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2 py-0.5 rounded">
                        {inq.referenceId}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${delivery.cls}`}>{delivery.label}</span>
                      <span className="text-[11px] text-slate-400">
                        {inq.submittedAt ? new Date(inq.submittedAt).toLocaleString() : ''}
                      </span>
                    </div>
                    <h3 className="text-base font-serif font-bold text-slate-900 mt-2">{inq.subject}</h3>
                    <span className="text-xs text-slate-500 block">
                      From: <strong>{inq.senderName}</strong> · {inq.senderEmail}
                    </span>
                  </div>
                  {inq.senderEmail && (
                    <a
                      href={replyHref(inq)}
                      className="inline-flex items-center gap-1.5 bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-4 py-1.5 text-xs font-bold shrink-0"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Reply by e-mail
                    </a>
                  )}
                </div>
                <p className="text-xs text-slate-600 bg-slate-50 p-4 rounded-2xl border border-slate-100 whitespace-pre-wrap">
                  {inq.message}
                </p>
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
