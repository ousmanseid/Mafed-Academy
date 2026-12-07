'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useHrStore } from '@/lib/use-hr-store';
import { useVisiblePoll } from '@/lib/use-visible-poll';
import {
  FileText,
  DollarSign,
  Calendar,
  CheckCircle2,
  Search,
  Plus,
  AlertTriangle,
  Loader2,
  UserCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function HrContractsPage() {
  const {
    contracts,
    contractSummary,
    employees,
    hiringDocket,
    refreshHiringDocket,
    loading,
    error,
    issueContract,
    onboardHiredCandidate,
  } = useHrStore();
  useVisiblePoll(refreshHiringDocket, 15_000);

  const [onboardingId, setOnboardingId] = useState<string | null>(null);
  const acceptedAwaitingRegistration = hiringDocket.filter((c) => c.status === 'OfferAccepted');

  const [search, setSearch] = useState('');
  const [isIssuing, setIsIssuing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [employeeId, setEmployeeId] = useState('');
  const [contractType, setContractType] = useState<'Permanent' | 'FixedTerm' | 'Probation'>('Permanent');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]!);
  const [endDate, setEndDate] = useState('');
  const [salaryEtb, setSalaryEtb] = useState(25000);

  useEffect(() => {
    if (!employeeId && employees.length > 0) {
      setEmployeeId(employees[0]!.id);
    }
  }, [employees, employeeId]);

  const filtered = contracts.filter(
    (contract) =>
      contract.employeeName.toLowerCase().includes(search.toLowerCase()) ||
      contract.employeeCode.toLowerCase().includes(search.toLowerCase()) ||
      contract.departmentName.toLowerCase().includes(search.toLowerCase())
  );

  const handleIssueContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || salaryEtb <= 0) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await issueContract({
        employeeId,
        contractType,
        startDate,
        endDate: endDate || undefined,
        salaryEtb: Number(salaryEtb),
      });
      setFeedback('New employment contract version issued and persisted to PostgreSQL.');
      setIsIssuing(false);
      setEndDate('');
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to issue employment contract.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Contracts &amp; Payroll Registry · MOD-11
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Employment Contracts &amp; Tenure Registry
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Track versioned salary structures, fixed-term renewals, probationary contracts, and base payroll commitments.
          </p>
        </div>

        <Button
          onClick={() => setIsIssuing((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4 text-[#B07D4F]" />
          <span>{isIssuing ? 'Cancel' : 'Issue / Renew Contract'}</span>
        </Button>
      </div>

      {feedback && (
        <div className="bg-[#F2F4FA] border border-[#D4DCF0] rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0B1843]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      {/* Issue / Renew Contract Form */}
      {isIssuing && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#0B1843]" />
            <span>Issue Versioned Employment Contract</span>
          </h2>
          <form onSubmit={handleIssueContract} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Staff Member</label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Contract Type</label>
              <select
                value={contractType}
                onChange={(e) => setContractType(e.target.value as 'Permanent' | 'FixedTerm' | 'Probation')}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                <option value="Permanent">Permanent</option>
                <option value="FixedTerm">FixedTerm</option>
                <option value="Probation">Probation</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Monthly Salary (ETB)</label>
              <Input
                type="number"
                min={1000}
                value={salaryEtb}
                onChange={(e) => setSalaryEtb(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Start Date</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">End Date (Optional)</label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div className="flex items-end">
              <Button
                type="submit"
                disabled={submitting || !employeeId}
                className="w-full h-10 bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold rounded-xl cursor-pointer"
              >
                {submitting ? 'Persisting Contract...' : 'Save Contract Version'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Payroll Summary Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Monthly Base Payroll</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">
            {contractSummary.monthlyPayrollEtb.toLocaleString()} ETB
          </p>
          <span className="text-[11px] text-emerald-700 font-bold mt-1 inline-block">
            {contractSummary.totalActiveContracts} active contract{contractSummary.totalActiveContracts === 1 ? '' : 's'}
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Permanent Faculty Ratio</p>
          <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">
            {contractSummary.totalActiveContracts > 0
              ? `${Math.round((contractSummary.permanentCount / contractSummary.totalActiveContracts) * 100)}% Permanent`
              : '0% Permanent'}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            {contractSummary.permanentCount} Permanent Staff
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Fixed-Term / Probation</p>
          <p className="text-2xl font-serif font-black text-amber-600 mt-1">
            {contractSummary.fixedTermCount} Contract{contractSummary.fixedTermCount === 1 ? '' : 's'}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Tracked for renewal cycles
          </span>
        </Card>
      </div>

      {/* Accepted Candidate Contracts Ready for Teacher Registration */}
      {acceptedAwaitingRegistration.length > 0 && (
        <Card className="p-5 bg-emerald-50/50 border border-emerald-200 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-serif font-black text-emerald-950 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-700" />
              Accepted Contracts — Awaiting Teacher Registration ({acceptedAwaitingRegistration.length})
            </h2>
            <Link href="/hr/hiring" className="text-xs font-bold text-[#0B1843] hover:underline">
              Open full Hiring Docket →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {acceptedAwaitingRegistration.map((item) => {
              const acceptedAt = item.contract?.respondedAt || item.offer?.respondedAt;
              return (
                <div
                  key={item.id}
                  className="bg-white border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-slate-900">
                      {item.candidateName} ({item.applicationCode})
                    </p>
                    <p className="text-slate-600">
                      {item.contract?.positionTitle || item.vacancyTitle} ·{' '}
                      {typeof item.contract?.salaryEtb === 'number'
                        ? `${item.contract.salaryEtb.toLocaleString()} ETB`
                        : 'Salary on file'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.email || '—'} · Accepted{' '}
                      {acceptedAt ? new Date(acceptedAt).toLocaleDateString() : 'recently'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    disabled={onboardingId === item.id}
                    onClick={async () => {
                      setOnboardingId(item.id);
                      setFormError(null);
                      try {
                        const res = await onboardHiredCandidate(item.id);
                        setFeedback(
                          `Registered ${item.candidateName} (${res?.employee?.employeeCode || ''}) with username "${res?.username}" and emailed one-time temporary password.`,
                        );
                      } catch (err) {
                        setFormError(err instanceof Error ? err.message : 'Unable to register teacher.');
                      } finally {
                        setOnboardingId(null);
                      }
                    }}
                    className="bg-emerald-700 hover:bg-[#0B1843] text-white text-xs font-bold rounded-xl shrink-0"
                  >
                    {onboardingId === item.id ? 'Registering...' : 'Register as Teacher'}
                  </Button>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Filter */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-400" />
        <Input
          placeholder="Filter contracts by employee name, code, or department..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 text-xs border-slate-200"
        />
      </div>

      {/* Contracts Ledger */}
      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && contracts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading employment contracts from database...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No employment contracts matched your filter.
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Staff Member</th>
                <th className="py-3.5 px-4">Version &amp; Type</th>
                <th className="py-3.5 px-4">Tenure Dates</th>
                <th className="py-3.5 px-4">Gross Monthly Base</th>
                <th className="py-3.5 px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((contract) => (
                <tr key={contract.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3.5 px-5">
                    <p className="font-bold text-slate-900">{contract.employeeName}</p>
                    <p className="text-[11px] text-slate-500">
                      {contract.employeeCode} · {contract.departmentName}
                    </p>
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        contract.contractType === 'Permanent'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      v{contract.versionNo} · {contract.contractType}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-mono text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>
                        {contract.startDate}
                        {contract.endDate ? ` → ${contract.endDate}` : ' → Indefinite'}
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    <div className="flex items-center gap-1">
                      <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{contract.salaryEtb.toLocaleString()} ETB</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-5">
                    <span
                      className={`inline-flex items-center gap-1 font-bold text-[11px] ${
                        contract.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> {contract.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
