'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { Activity, Plus, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportNetworkPage() {
  const { networkAps, loading, error, upsertNetworkAp } = useItSupportStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [apCode, setApCode] = useState('');
  const [ssid, setSsid] = useState('MAFED-CAMPUS');
  const [location, setLocation] = useState('');
  const [vlanTag, setVlanTag] = useState('VLAN-10');
  const [ipAddress, setIpAddress] = useState('');
  const [status, setStatus] = useState('Operational');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apCode.trim() || !location.trim()) return;
    setSubmitting(true);
    try {
      await upsertNetworkAp({
        apCode: apCode.trim(),
        ssid: ssid.trim(),
        location: location.trim(),
        vlanTag: vlanTag.trim() || undefined,
        ipAddress: ipAddress.trim() || undefined,
        status,
      });
      toast.success('Network access point saved.');
      setIsAdding(false);
      setApCode('');
      setLocation('');
      setIpAddress('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save AP.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '', location: '' });
  const visible = networkAps.filter(
    (r) =>
      matchesSearch(filters.applied.search, r.apCode, r.ssid, r.location, r.ipAddress) &&
      (!filters.applied.status || r.status === filters.applied.status) &&
      (!filters.applied.location || r.location === filters.applied.location),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Campus Network
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Network &amp; Wi-Fi Access Points
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Track campus routers, VLANs, wireless AP status, and network latency incidents.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isAdding ? 'Cancel' : 'Register / Update AP'}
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
          <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input placeholder="AP Code (e.g. AP-BLDG-A1)" value={apCode} onChange={(e) => setApCode(e.target.value)} required />
            <Input placeholder="SSID" value={ssid} onChange={(e) => setSsid(e.target.value)} required />
            <Input placeholder="Building / Hall Location" value={location} onChange={(e) => setLocation(e.target.value)} required />
            <Input placeholder="VLAN Tag" value={vlanTag} onChange={(e) => setVlanTag(e.target.value)} />
            <Input placeholder="Management IP" value={ipAddress} onChange={(e) => setIpAddress(e.target.value)} />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="Operational">Operational</option>
              <option value="Degraded">Degraded</option>
              <option value="Offline">Offline</option>
            </select>
            <div className="md:col-span-3 flex justify-end">
              <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Saving...' : 'Save Access Point'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {networkAps.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Access point, network name or place' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(networkAps, (r) => r.status, readable) },
            { id: 'location', type: 'select', label: 'Location', allLabel: 'All locations', options: optionsFrom(networkAps, (r) => r.location) },
          ]}
        />
      )}

      {loading && networkAps.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading network nodes...</span>
        </Card>
      ) : networkAps.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No wireless access points or network nodes registered yet.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((ap) => (
            <Card key={ap.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#0B1843] flex items-center gap-1.5">
                  <Activity className="w-4 h-4" />
                  {ap.apCode}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                  {readable(ap.status)}
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">{ap.location}</h3>
              <p className="text-xs text-slate-600">
                SSID: {ap.ssid} {ap.vlanTag ? `· ${ap.vlanTag}` : ''}
              </p>
              <p className="text-[11px] font-mono text-slate-500">
                {ap.ipAddress || 'DHCP'} · {ap.connectedClientsCount} clients
                {ap.latencyMs !== null && ap.latencyMs !== undefined ? ` · ${ap.latencyMs}ms` : ''}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
