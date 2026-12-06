'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Search, ArrowLeft, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';

export default function StudentInvoicesPage() {
  const [obligations, setObligations] = useState<any[]>(() => {
    const cached = getCachedSnapshot<any[]>('/api/v1/finance/invoices');
    return Array.isArray(cached) ? cached : [];
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(
    () => !Array.isArray(getCachedSnapshot<any[]>('/api/v1/finance/invoices')),
  );

  const loadObligations = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/finance/invoices');
      const { ok, data } = await cachedJsonFetch<any[]>('/api/v1/finance/invoices', {
        ttlMs: 15_000,
        force,
      });
      if (ok && Array.isArray(data)) {
        setObligations(data);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadObligations();
  }, [loadObligations]);

  useRealtimeSync(['finance'], () => void loadObligations(true, true));

  const filtered = obligations.filter((inv) => {
    const q = search.trim().toLowerCase();
    const sName = String(inv.studentName || inv.student?.person?.firstName || '').toLowerCase();
    const sCode = String(inv.studentCode || inv.student?.studentCode || '').toLowerCase();
    const num = String(inv.obligationNumber || inv.invoiceNumber || inv.id || '').toLowerCase();
    const matchesSearch = !q || num.includes(q) || sName.includes(q) || sCode.includes(q);
    if (statusFilter === 'ALL') return matchesSearch;
    return matchesSearch && String(inv.status || '').toUpperCase() === statusFilter;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Student Invoices &amp; Billing
            </h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              UC-30 / IC-12 / BR-024
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Live student monthly billing obligations and settlement balances from PostgreSQL
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadObligations(false, true)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900 font-serif">Unpaid &amp; Active Obligations</h2>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search student or obligation..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-56"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="UNPAID">Unpaid</option>
              <option value="PARTIAL">Partial</option>
              <option value="PAID">Paid</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Obligation ID</th>
                <th className="py-2.5 px-3">Student</th>
                <th className="py-2.5 px-3">Due Date</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    {isLoading ? 'Loading obligations...' : 'No unpaid student obligations found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      {inv.obligationNumber || inv.invoiceNumber || String(inv.id).slice(0, 8)}
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-800 block">
                        {inv.studentName || inv.student?.studentCode || 'Student'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      ETB {Number(inv.remainingAmount ?? inv.amountEtb ?? 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-3">
                      <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        {inv.status || 'Unpaid'}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <Link href="/finance/payments" className="text-xs font-bold text-[#0C3B2E] hover:underline">
                        Verify Payment
                      </Link>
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
