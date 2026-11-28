'use client';

import React, { useState } from 'react';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { HardDrive, Plus, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportHardwarePage() {
  const { hardware, loading, error, registerHardware } = useItSupportStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [serialNumber, setSerialNumber] = useState('');
  const [assetType, setAssetType] = useState('Laptop');
  const [modelName, setModelName] = useState('');
  const [assignedLocationOrUser, setAssignedLocationOrUser] = useState('');
  const [warrantyUntil, setWarrantyUntil] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialNumber.trim() || !modelName.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await registerHardware({
        serialNumber: serialNumber.trim(),
        assetType,
        modelName: modelName.trim(),
        assignedLocationOrUser: assignedLocationOrUser.trim() || undefined,
        warrantyUntil: warrantyUntil || undefined,
      });
      setFeedback('Hardware peripheral registered in PostgreSQL.');
      setIsAdding(false);
      setSerialNumber('');
      setModelName('');
      setAssignedLocationOrUser('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save hardware asset.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Physical Peripherals Ledger · hardware_asset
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
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isAdding ? 'Cancel' : 'Add Hardware Asset'}
        </Button>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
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
            <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
              {submitting ? 'Saving...' : 'Save Asset'}
            </Button>
          </form>
        </Card>
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && hardware.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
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
              {hardware.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4 text-[#0C3B2E]" />
                      <span>{item.modelName}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">{item.serialNumber}</p>
                  </td>
                  <td className="py-3 px-4">{item.assetType}</td>
                  <td className="py-3 px-4">{item.assignedLocationOrUser || 'IT Stock'}</td>
                  <td className="py-3 px-5">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                      {item.status}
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
