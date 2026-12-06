'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Plus,
  CheckCircle,
  Shield,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';

interface FeeVersionRow {
  id: string;
  versionNo: number;
  status: string;
  createdAt: string;
  feeItems: Array<{
    id: string;
    category: string;
    amountEtb: string | number;
    frequency: string;
    grade?: { id: string; name: string } | null;
  }>;
}

export default function FeeTariffsPage() {
  const [feeVersions, setFeeVersions] = useState<FeeVersionRow[]>(() => {
    const cached = getCachedSnapshot<FeeVersionRow[]>('/api/v1/finance/tariffs');
    return Array.isArray(cached) ? cached : [];
  });
  const [grades, setGrades] = useState<Array<{ id: string; name: string }>>(() => {
    const gRes = getCachedSnapshot<any>('/api/v1/academics/grades');
    return Array.isArray(gRes?.data) ? gRes.data : Array.isArray(gRes) ? gRes : [];
  });
  const [years, setYears] = useState<Array<{ id: string; name: string }>>(() => {
    const yRes = getCachedSnapshot<any>('/api/v1/academics/years');
    return Array.isArray(yRes?.data) ? yRes.data : Array.isArray(yRes) ? yRes : [];
  });
  const [isLoading, setIsLoading] = useState(
    () => !Array.isArray(getCachedSnapshot<FeeVersionRow[]>('/api/v1/finance/tariffs')),
  );
  const [showModal, setShowModal] = useState(false);
  const [academicYearId, setAcademicYearId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [category, setCategory] = useState('Application');
  const [amountEtb, setAmountEtb] = useState(500);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTariffs = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/finance/tariffs');
      const [fvOut, gOut, yOut] = await Promise.all([
        cachedJsonFetch<FeeVersionRow[]>('/api/v1/finance/tariffs', { ttlMs: 15_000, force }).catch(() => null),
        cachedJsonFetch<any>('/api/v1/academics/grades', { ttlMs: 60_000, force }).catch(() => null),
        cachedJsonFetch<any>('/api/v1/academics/years', { ttlMs: 60_000, force }).catch(() => null),
      ]);
      const fvRes = fvOut?.ok ? fvOut.data : null;
      const gRes = gOut?.ok ? gOut.data : null;
      const yRes = yOut?.ok ? yOut.data : null;
      if (Array.isArray(fvRes)) setFeeVersions(fvRes);
      const gList = Array.isArray(gRes?.data) ? gRes.data : Array.isArray(gRes) ? gRes : [];
      setGrades(gList);
      const yList = Array.isArray(yRes?.data) ? yRes.data : Array.isArray(yRes) ? yRes : [];
      setYears(yList);
      if (yList.length > 0) setAcademicYearId((prev) => prev || yList[0].id);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTariffs();
  }, [loadTariffs]);

  useRealtimeSync(['finance'], () => void loadTariffs(true, true));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!academicYearId) {
      setFeedback('Error: Select an academic year first.');
      return;
    }

    const res = await fetch('/api/v1/finance/tariffs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        academicYearId,
        notes: `${category} tariff proposal`,
        feeItems: [
          {
            gradeId: gradeId || undefined,
            category,
            amountEtb: Number(amountEtb),
            frequency: category === 'Application' ? 'OneTime' : 'Monthly',
          },
        ],
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success !== false) {
      setShowModal(false);
      invalidateClientCache('/api/v1/finance/tariffs');
      setFeedback('Fee tariff proposal saved to PostgreSQL (Pending Director Approval).');
      await loadTariffs(true, true);
    } else {
      setFeedback(`Error: ${data?.error?.message || data?.error || 'Could not create tariff proposal'}`);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Fee Tariffs &amp; Schedules
            </h1>
            <Badge variant="neutral" className="bg-amber-50 text-amber-900 border-amber-200 text-xs">
              Rule BR-023 / BR-026
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Live database institutional fee tariff versions (Application, Registration, Tuition) in Ethiopian Birr
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadTariffs(false, true)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            Propose Fee Structure
          </button>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-amber-950">Statutory Fee Modification Boundary (BR-023)</div>
          <p className="mt-0.5 leading-relaxed text-amber-900">
            Active fee items of category <strong>Application</strong> automatically determine the live registration application fee displayed to applicants and verified by Finance.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {showModal && (
        <Card className="p-6 border border-slate-200 bg-white rounded-2xl shadow-md space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Propose New Fee Version</h3>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="font-bold block mb-1">Academic Year</label>
              <select
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white"
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Grade (Optional / Global)</label>
              <select
                value={gradeId}
                onChange={(e) => setGradeId(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">All Grades (School-Wide)</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Fee Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="Application">Application</option>
                <option value="Registration">Registration</option>
                <option value="Tuition">Tuition</option>
                <option value="Lab">Lab</option>
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Amount (ETB)</label>
              <input
                type="number"
                min={1}
                value={amountEtb}
                onChange={(e) => setAmountEtb(Number(e.target.value))}
                className="w-full p-2 rounded-lg border border-slate-300"
              />
            </div>
            <div className="sm:col-span-2 md:col-span-4 flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowModal(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" className="bg-[#0C3B2E] text-white">
                Submit Proposal
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {feeVersions.length === 0 ? (
          <Card className="p-8 md:col-span-2 text-center text-xs text-slate-400">
            {isLoading ? 'Loading fee versions from PostgreSQL...' : 'No fee structure versions configured.'}
          </Card>
        ) : (
          feeVersions.map((fv) => (
            <Card key={fv.id} className="p-5 border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="font-mono font-bold text-sm text-[#0C3B2E]">
                  Fee Tariff Version v{fv.versionNo}
                </span>
                <Badge className={fv.status === 'Active' || fv.status === 'Approved' ? 'bg-emerald-50 text-emerald-800 border-emerald-200 text-xs' : 'bg-amber-50 text-amber-800 text-xs'}>
                  {fv.status}
                </Badge>
              </div>
              <div className="space-y-1.5 text-xs">
                {fv.feeItems.map((item) => (
                  <div key={item.id} className="flex items-center justify-between p-2 rounded bg-slate-50 border border-slate-100">
                    <div>
                      <span className="font-bold text-slate-800">{item.category}</span>
                      <span className="text-slate-500 ml-2">({item.grade?.name || 'All Grades'} · {item.frequency})</span>
                    </div>
                    <span className="font-mono font-bold text-slate-900">
                      ETB {Number(item.amountEtb || 0).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
