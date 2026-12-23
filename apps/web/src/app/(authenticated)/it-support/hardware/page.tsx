'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { HardDrive, Plus, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportHardwarePage() {
  const { hardware, loading, error, registerHardware } = useItSupportStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [serialNumber, setSerialNumber] = useState('');
  const [assetType, setAssetType] = useState('Laptop');
  const [modelName, setModelName] = useState('');
  const [assignedLocationOrUser, setAssignedLocationOrUser] = useState('');
  const [warrantyUntil, setWarrantyUntil] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialNumber.trim() || !modelName.trim()) return;
    setSubmitting(true);
    try {
      await registerHardware({
        serialNumber: serialNumber.trim(),
        assetType,
        modelName: modelName.trim(),
        assignedLocationOrUser: assignedLocationOrUser.trim() || undefined,
        warrantyUntil: warrantyUntil || undefined,
      });
      toast.success('Hardware peripheral registered.');
      setIsAdding(false);
      setSerialNumber('');
      setModelName('');
      setAssignedLocationOrUser('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save hardware asset.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', status: '', type: '' });
  const visible = hardware.filter(
    (r) =>
      matchesSearch(filters.applied.search, r.serialNumber, r.modelName, r.assignedLocationOrUser) &&
      (!filters.applied.status || r.status === filters.applied.status) &&
      (!filters.applied.type || r.assetType === filters.applied.type),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Hardware Inventory
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Hardware Inventory &amp; Peripherals
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Track projectors, switches, printers, UPS backups, and laptop allocations across campus.
          </p>
        </div>

        <Button
          onClick={() => setIsAdding((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isAdding ? 'Cancel' : 'Add Hardware Asset'}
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
            <Input placeholder="Serial Number" value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} required />
            <select
              value={assetType}
              onChange={(e) => setAssetType(e.target.value)}
              className="h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="Laptop">Laptop</option>
              <option value="Desktop">Desktop</option>
              <option value="Projector">Projector</option>
              <option value="Printer">Printer</option>
              <option value="Switch">Switch</option>
              <option value="Ups">UPS</option>
            </select>
            <Input placeholder="Model Name" value={modelName} onChange={(e) => setModelName(e.target.value)} required />
            <Input placeholder="Assigned Room or Staff" value={assignedLocationOrUser} onChange={(e) => setAssignedLocationOrUser(e.target.value)} />
            <Input type="date" value={warrantyUntil} onChange={(e) => setWarrantyUntil(e.target.value)} />
            <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer">
              {submitting ? 'Saving...' : 'Save Asset'}
            </Button>
          </form>
        </Card>
      )}

      {hardware.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Serial number, model, place or person' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(hardware, (r) => r.status, readable) },
            { id: 'type', type: 'select', label: 'Type', allLabel: 'All types', options: optionsFrom(hardware, (r) => r.assetType) },
          ]}
        />
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && hardware.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
            <span>Loading hardware inventory...</span>
          </div>
        ) : hardware.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No hardware assets logged yet.</div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Serial &amp; Model</th>
                <th className="py-3.5 px-4">Type</th>
                <th className="py-3.5 px-4">Assigned To</th>
                <th className="py-3.5 px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visible.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4 text-[#0B1843]" />
                      <span>{item.modelName}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">{item.serialNumber}</p>
                  </td>
                  <td className="py-3 px-4">{item.assetType}</td>
                  <td className="py-3 px-4">{item.assignedLocationOrUser || 'IT Stock'}</td>
                  <td className="py-3 px-5">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                      {readable(item.status)}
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
