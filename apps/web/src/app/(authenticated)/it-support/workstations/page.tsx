'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { Monitor, Plus, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportWorkstationsPage() {
  const { workstations, loading, error, registerWorkstation, updateWorkstationStatus } =
    useItSupportStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [assetTag, setAssetTag] = useState('');
  const [hostname, setHostname] = useState('');
  const [labOrLocation, setLabOrLocation] = useState('');
  const [osVersion, setOsVersion] = useState('Ubuntu 24.04 LTS');
  const [ipAddress, setIpAddress] = useState('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetTag.trim() || !hostname.trim() || !labOrLocation.trim()) return;
    setSubmitting(true);
    try {
      await registerWorkstation({
        assetTag: assetTag.trim(),
        hostname: hostname.trim(),
        labOrLocation: labOrLocation.trim(),
        osVersion: osVersion.trim(),
        ipAddress: ipAddress.trim() || undefined,
      });
      toast.success('Workstation terminal registered.');
      setIsAdding(false);
      setAssetTag('');
      setHostname('');
      setLabOrLocation('');
      setIpAddress('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to register workstation.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '', location: '' });
  const visible = workstations.filter(
    (r) =>
      matchesSearch(filters.applied.search, r.assetTag, r.hostname, r.ipAddress, r.osVersion) &&
      (!filters.applied.status || r.status === filters.applied.status) &&
      (!filters.applied.location || r.labOrLocation === filters.applied.location),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Workstations
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Workstations &amp; Computer Lab Fleet
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Monitor campus terminal status, lab locations, OS versions, and maintenance transitions.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isAdding ? 'Cancel' : 'Register Workstation'}
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isAdding && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleRegister} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input placeholder="Asset Tag (e.g. WS-LAB1-01)" value={assetTag} onChange={(e) => setAssetTag(e.target.value)} required />
            <Input placeholder="Hostname (e.g. lab1-pc01.local)" value={hostname} onChange={(e) => setHostname(e.target.value)} required />
            <Input placeholder="Lab / Office Location" value={labOrLocation} onChange={(e) => setLabOrLocation(e.target.value)} required />
            <Input placeholder="OS Version" value={osVersion} onChange={(e) => setOsVersion(e.target.value)} required />
            <Input placeholder="IP Address (optional)" value={ipAddress} onChange={(e) => setIpAddress(e.target.value)} />
            <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer">
              {submitting ? 'Saving...' : 'Save Workstation'}
            </Button>
          </form>
        </Card>
      )}

      {workstations.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Asset tag, host name, IP or system' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(workstations, (r) => r.status, readable) },
            { id: 'location', type: 'select', label: 'Location', allLabel: 'All locations', options: optionsFrom(workstations, (r) => r.labOrLocation) },
          ]}
        />
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && workstations.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading workstations...</span>
          </div>
        ) : workstations.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No workstations registered yet.</div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Asset Tag &amp; Host</th>
                <th className="py-3.5 px-4">Location</th>
                <th className="py-3.5 px-4">OS / IP</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">State Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visible.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Monitor className="w-4 h-4 text-[#0B1843]" />
                      <span>{w.assetTag}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">{w.hostname}</p>
                  </td>
                  <td className="py-3 px-4">{w.labOrLocation}</td>
                  <td className="py-3 px-4 text-slate-600">
                    {w.osVersion} {w.ipAddress ? `(${w.ipAddress})` : ''}
                  </td>
                  <td className="py-3 px-4">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                      {readable(w.status)}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-right">
                    <select
                      aria-label={`Status for ${w.assetTag}`}
                      value={w.status}
                      onChange={(e) => void updateWorkstationStatus(w.id, e.target.value)}
                      className="h-8 px-2 rounded border border-slate-200 text-xs bg-white"
                    >
                      <option value="Online">Online</option>
                      <option value="Maintenance">Maintenance</option>
                      <option value="Offline">Offline</option>
                      <option value="Decommissioned">Decommissioned</option>
                    </select>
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
