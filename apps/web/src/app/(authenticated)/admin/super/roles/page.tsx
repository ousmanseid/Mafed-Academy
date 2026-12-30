'use client';

import React, { useState } from 'react';
import { getActorDisplayName } from '@mafed/shared';
import {
  Search,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';

export default function RbacRolesMatrixPage() {
  const { roles } = useSuperAdminStore();
  const [searchTerm, setSearchTerm] = useState('');

  const filteredRoles = roles.filter((r) => {
    const q = searchTerm.toLowerCase();
    return (
      r.code.toLowerCase().includes(q) ||
      r.name.toLowerCase().includes(q) ||
      (r.authorityBoundary || '').toLowerCase().includes(q) ||
      r.permissions.some((p) => p.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Roles &amp; permissions
          </h1>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter role or permission..."
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
          />
        </div>
      </div>

      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Role</th>
                <th className="p-3.5">Type</th>
                <th className="p-3.5 text-center">Active Users</th>
                <th className="p-3.5">Permissions</th>
                <th className="p-3.5">Scope</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRoles.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">
                    No roles matched the current filter.
                  </td>
                </tr>
              ) : (
                filteredRoles.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3.5 font-bold text-stitch-gold-700">{getActorDisplayName(r.code, r.name)}</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                        {r.isSystemRole ? 'Built-in' : 'Custom'}
                      </span>
                    </td>
                    <td className="p-3.5 text-center font-mono font-bold text-stitch-primary">
                      {r.assignedUsers}
                    </td>
                    <td className="p-3.5 max-w-xs text-slate-700 text-[11px] leading-relaxed font-mono">
                      {r.permissions.length > 0 ? (
                        <details>
                          <summary className="cursor-pointer font-sans">{r.permissions.length} permissions</summary>
                          {r.permissions.join(', ')}
                        </details>
                      ) : '—'}
                    </td>
                    <td className="p-3.5 max-w-xs text-slate-600 text-[11px] italic leading-relaxed">
                      {r.authorityBoundary || '—'}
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
