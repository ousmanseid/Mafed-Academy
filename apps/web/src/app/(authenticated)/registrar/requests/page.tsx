'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';

export default function RegistrarRequestsPage() {
  const [requests, setRequests] = useState<any[]>(() => {
    const cached = getCachedSnapshot<any>('/api/v1/student-services/documents');
    return Array.isArray(cached) ? cached : Array.isArray(cached?.data) ? cached.data : [];
  });
  const [isLoading, setIsLoading] = useState(
    () => !getCachedSnapshot<any>('/api/v1/student-services/documents'),
  );

  const loadRequests = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      const url = '/api/v1/student-services/documents';
      if (force) invalidateClientCache(url);
      const { ok, data: json } = await cachedJsonFetch<any>(url, { ttlMs: 15_000, force });
      if (ok && Array.isArray(json)) {
        setRequests(json);
      } else if (ok && Array.isArray(json?.data)) {
        setRequests(json.data);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useRealtimeSync(['registrar', 'students'], () => void loadRequests(true, true));

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <MessageSquare className="w-4 h-4" />
            <span>Document &amp; Certificate Service Requests · MOD-14</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Academic &amp; Document Requests Docket
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Live PostgreSQL queue of official transcript, enrollment certificate, and guardian inquiry requests
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadRequests(false, true)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Review and fulfill institutional transcript, enrollment certificate, and verification letter requests."
      />

      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
          <FileText className="w-4 h-4 text-stitch-gold-700" />
          <span>Active Requests Docket ({requests.length})</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Request ID</th>
                <th className="py-2.5 px-3">Student ID</th>
                <th className="py-2.5 px-3">Document / Inquiry Type</th>
                <th className="py-2.5 px-3">Submitted At</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    {isLoading ? 'Loading requests from PostgreSQL...' : 'No active service requests in database.'}
                  </td>
                </tr>
              ) : (
                requests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-[#0B1843]">
                      {String(req.id).slice(0, 8).toUpperCase()}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700">{req.studentId}</td>
                    <td className="py-3 px-3 font-semibold text-slate-900">{req.docType}</td>
                    <td className="py-3 px-3 text-slate-500">
                      {req.createdAt ? new Date(req.createdAt).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        {req.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
