'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { ShieldCheck, Plus, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportSoftwarePage() {
  const { software, loading, error, registerSoftware } = useItSupportStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [productName, setProductName] = useState('');
  const [vendor, setVendor] = useState('');
  const [licenseType, setLicenseType] = useState('Seat');
  const [seatsTotal, setSeatsTotal] = useState(50);
  const [seatsAssigned, setSeatsAssigned] = useState(0);
  const [expiresAt, setExpiresAt] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim() || !vendor.trim()) return;
    setSubmitting(true);
    try {
      await registerSoftware({
        productName: productName.trim(),
        vendor: vendor.trim(),
        licenseType,
        seatsTotal: Number(seatsTotal),
        seatsAssigned: Number(seatsAssigned),
        expiresAt: expiresAt || undefined,
      });
      toast.success('Software license entitlement saved.');
      setIsAdding(false);
      setProductName('');
      setVendor('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save software license.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '', license: '', vendor: '' });
  const visible = software.filter(
    (r) =>
      matchesSearch(filters.applied.search, r.productName, r.vendor) &&
      (!filters.applied.status || r.status === filters.applied.status) &&
      (!filters.applied.license || r.licenseType === filters.applied.license) &&
      (!filters.applied.vendor || r.vendor === filters.applied.vendor),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Software Licenses
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Software Licenses &amp; Seat Compliance
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Audit campus software seats, renewals, and educational site subscriptions.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isAdding ? 'Cancel' : 'Register License'}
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
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input placeholder="Software Product Name" value={productName} onChange={(e) => setProductName(e.target.value)} required />
            <Input placeholder="Vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} required />
            <select
              value={licenseType}
              onChange={(e) => setLicenseType(e.target.value)}
              className="h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="Seat">Seat</option>
              <option value="Site">Site</option>
              <option value="Subscription">Subscription</option>
            </select>
            <Input type="number" min={1} placeholder="Total Seats" value={seatsTotal} onChange={(e) => setSeatsTotal(Number(e.target.value))} required />
            <Input type="number" min={0} placeholder="Assigned Seats" value={seatsAssigned} onChange={(e) => setSeatsAssigned(Number(e.target.value))} />
            <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            <div className="md:col-span-3 flex justify-end">
              <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Saving...' : 'Save License'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {software.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Product or vendor' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(software, (r) => r.status, readable) },
            { id: 'license', type: 'select', label: 'License', allLabel: 'All licenses', options: optionsFrom(software, (r) => r.licenseType) },
            { id: 'vendor', type: 'select', label: 'Vendor', allLabel: 'All vendors', options: optionsFrom(software, (r) => r.vendor) },
          ]}
        />
      )}

      {loading && software.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading software licenses...</span>
        </Card>
      ) : software.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No software licenses recorded yet.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((sw) => (
            <Card key={sw.id} className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                  {readable(sw.status)}
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900">{sw.productName}</h3>
              <p className="text-xs text-slate-600">
                {sw.vendor} · {sw.licenseType} License
              </p>
              <p className="text-xs font-mono font-bold text-[#0B1843]">
                {sw.seatsAssigned} / {sw.seatsTotal} seats assigned
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
