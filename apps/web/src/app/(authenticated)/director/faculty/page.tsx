'use client';

import React from 'react';
import { readable } from '@/lib/display-text';
import { useDirectorStore } from '@/lib/use-director-store';
import { Users, Search, AlertTriangle, Loader2 } from 'lucide-react';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';

export default function DirectorFacultyPage() {
  const { facultyState, loading, error } = useDirectorStore();
  const filters = useFilters({ search: '', department: '', type: '' });
  const { search, department, type } = filters.applied;

  const filtered = facultyState.employees.filter(
    (e) =>
      matchesSearch(search, e.fullName, e.employeeCode, e.roleTitle) &&
      (!department || e.department === department) &&
      (!type || (e.employmentType || 'Permanent') === type),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          Faculty &amp; Workforce Governance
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
          <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">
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

      {facultyState.employees.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={filtered.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Name, code or role' },
            { id: 'department', type: 'select', label: 'Department', allLabel: 'All departments', options: optionsFrom(facultyState.employees, (e) => e.department) },
            { id: 'type', type: 'select', label: 'Contract type', allLabel: 'All types', options: optionsFrom(facultyState.employees, (e) => e.employmentType || 'Permanent', readable) },
          ]}
        />
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && facultyState.employees.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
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
                      <Users className="w-3.5 h-3.5 text-[#0B1843]" />
                      <span>{emp.fullName}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">{emp.employeeCode}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-800">{emp.roleTitle}</p>
                    <p className="text-[11px] text-slate-500">{emp.department}</p>
                  </td>
                  <td className="py-3 px-4">{readable(emp.employmentType || 'Permanent')}</td>
                  <td className="py-3 px-5">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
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
