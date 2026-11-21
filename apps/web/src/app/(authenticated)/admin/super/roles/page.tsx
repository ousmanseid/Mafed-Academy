'use client';

import React, { useState } from 'react';
import {
  Users,
  Shield,
  CheckCircle,
  AlertTriangle,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';
import { RbacRoleDefinition } from '@/lib/superadmin-data';

export default function RbacRolesMatrixPage() {
  const { roles } = useSuperAdminStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const filteredRoles = roles.filter((r) => {
    const matchesCategory = categoryFilter === 'ALL' || r.category === categoryFilter;
    const matchesSearch =
      r.actorCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.roleTitle.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.permissionScope.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Shield className="w-4 h-4" />
          <span>SC-03 · 15-Actor RBAC Architecture & Governance Matrix</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Institutional Role-Based Access Control (RBAC) Architecture
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Cryptographically separated permissions, zero privilege escalation, and statutory boundary-of-authority guards
        </p>
      </div>

      {/* Filter and Search Bar */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by code, role title, or scope..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
          >
            <option value="ALL">All Categories</option>
            <option value="GOVERNANCE">Governance</option>
            <option value="ACADEMIC_LEADERSHIP">Academic Leadership</option>
            <option value="OPERATIONS">Operations & Records</option>
            <option value="INSTRUCTION">Instruction / Faculty</option>
            <option value="PORTAL">Public & Student Portals</option>
          </select>
        </div>
      </Card>

      {/* Roles Matrix Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Actor Code</th>
                <th className="p-3.5">Institutional Role</th>
                <th className="p-3.5">Category</th>
                <th className="p-3.5 text-center">Active Users</th>
                <th className="p-3.5">Authorized Permissions Scope</th>
                <th className="p-3.5">Statutory Governance Boundary</th>
                <th className="p-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRoles.map((r) => (
                <tr key={r.actorCode} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-stitch-gold-700">{r.actorCode}</td>
                  <td className="p-3.5 font-bold text-slate-900">{r.roleTitle}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                      {r.category}
                    </span>
                  </td>
                  <td className="p-3.5 text-center font-mono font-bold text-stitch-primary">
                    {r.assignedUsersCount}
                  </td>
                  <td className="p-3.5 max-w-xs text-slate-700 text-[11px] leading-relaxed">
                    {r.permissionScope}
                  </td>
                  <td className="p-3.5 max-w-xs text-slate-600 text-[11px] italic leading-relaxed">
                    {r.governanceBoundary}
                  </td>
                  <td className="p-3.5 text-right">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      <CheckCircle className="w-3 h-3" />
                      Audited
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
