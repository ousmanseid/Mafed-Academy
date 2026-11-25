'use client';

import React, { useState } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  FileText,
  DollarSign,
  Calendar,
  Lock,
  Building,
  CheckCircle2,
  AlertCircle,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrContractsPage() {
  const { employees, metrics } = useHrStore();
  const [search, setSearch] = useState('');

  const filtered = employees.filter(
    (e) =>
      e.fullName.toLowerCase().includes(search.toLowerCase()) ||
      e.employeeCode.toLowerCase().includes(search.toLowerCase()) ||
      e.department.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Employment Contracts & Payroll · MOD-11 / TC-055 / TC-056
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Faculty Employment Contracts & Compensation Tiers
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authoritative compensation records, contract renewal milestones, and payroll tier allocations.
          </p>
        </div>
      </div>

      {/* Contract Privacy Notice (TC-055) */}
      <Card className="p-5 bg-gradient-to-r from-amber-50 to-emerald-50/50 border border-amber-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-amber-900">
          <Lock className="w-4 h-4 text-amber-700" />
          <span>Confidentiality Restriction (TC-055)</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Under security benchmark TC-055, employment contract terms, monthly compensation, and payroll grades
          are strictly confidential and restricted to the <strong>HR Officer (ACT-06)</strong> and the{' '}
          <strong>School Director (ACT-03)</strong>. Peer faculty cannot access salary schedules.
        </p>
      </Card>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Monthly Faculty Payroll Budget
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">
            {(metrics.monthlyPayrollEtb / 1000000).toFixed(2)}M ETB
          </p>
          <span className="text-[11px] text-emerald-700 font-bold mt-1 inline-block">
            100% Tax Compliant (ERCA)
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Active Permanent Contracts
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">
            {metrics.fullTimeCount} Staff
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Permanent Tenure Scheme
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Fixed-Term & Specialist
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">
            {metrics.contractCount} Staff
          </p>
          <span className="text-[11px] text-blue-700 font-bold mt-1 inline-block">
            Renewable Annual Sabbaticals
          </span>
        </Card>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search contracts by employee name, code, or department..."
          className="pl-10 rounded-xl bg-white border-slate-200 text-xs"
        />
      </div>

      {/* Contracts Table */}
      <Card className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
            <tr>
              <th className="py-4 px-6">Employee</th>
              <th className="py-4 px-4">Department & Role</th>
              <th className="py-4 px-4">Contract Scheme</th>
              <th className="py-4 px-4">Hire Date</th>
              <th className="py-4 px-4">Monthly Salary (ETB)</th>
              <th className="py-4 px-6 text-right">Contract Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-sans">
            {filtered.map((emp) => (
              <tr key={emp.id} className="hover:bg-slate-50/80">
                <td className="py-4 px-6">
                  <span className="font-bold text-slate-900 block">{emp.fullName}</span>
                  <span className="font-mono text-[11px] text-slate-400">{emp.employeeCode}</span>
                </td>
                <td className="py-4 px-4">
                  <span className="font-medium text-slate-900 block">{emp.department}</span>
                  <span className="text-[11px] text-slate-500">{emp.roleTitle}</span>
                </td>
                <td className="py-4 px-4">
                  <span className="font-semibold text-slate-800">{emp.employmentType}</span>
                </td>
                <td className="py-4 px-4 text-slate-600">{emp.hireDate}</td>
                <td className="py-4 px-4 font-mono font-bold text-[#0C3B2E]">
                  {emp.salaryMonthlyEtb.toLocaleString()} ETB
                </td>
                <td className="py-4 px-6 text-right">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                    {emp.contractStatus}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
