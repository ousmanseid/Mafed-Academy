'use client';

import React, { useState } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import { Users, Search, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export default function DirectorFacultyPage() {
  const { facultyState, loading, error } = useDirectorStore();
  const [search, setSearch] = useState('');

  const filtered = facultyState.employees.filter(
    (e: any) =>
      String(e.fullName || '').toLowerCase().includes(search.toLowerCase()) ||
      String(e.employeeCode || '').toLowerCase().includes(search.toLowerCase()) ||
      String(e.department || '').toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
          Faculty &amp; Workforce Governance · ACT-03
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Institutional Faculty Directory &amp; Payroll Overview
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          School-wide staff allocation, department roster, and contract expenditure summary.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Active Contracts</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">
            {facultyState.contractSummary.totalActiveContracts}
          </p>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Monthly Base Payroll</p>
          <p className="text-2xl font-serif font-black text-[#0C3B2E] mt-1">
            {facultyState.contractSummary.monthlyPayrollEtb.toLocaleString()} ETB
          </p>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Permanent Faculty</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">
            {facultyState.contractSummary.permanentCount}
          </p>
        </Card>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-400" />
        <Input
          placeholder="Search faculty by name, employee code, or department..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 text-xs border-slate-200"
        />
      </div>

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && facultyState.employees.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading institutional staff directory...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No faculty members matched your filter.</div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Staff Member</th>
                <th className="py-3.5 px-4">Role &amp; Department</th>
                <th className="py-3.5 px-4">Contract Type</th>
                <th className="py-3.5 px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((emp: any) => (
                <tr key={emp.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#0C3B2E]" />
                      <span>{emp.fullName}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">{emp.employeeCode}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-800">{emp.roleTitle}</p>
                    <p className="text-[11px] text-slate-500">{emp.department}</p>
                  </td>
                  <td className="py-3 px-4">{emp.employmentType || 'Permanent'}</td>
                  <td className="py-3 px-5">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                      {emp.status || 'Active'}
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
