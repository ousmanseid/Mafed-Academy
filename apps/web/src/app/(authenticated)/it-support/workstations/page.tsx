'use client';

import React, { useState } from 'react';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { Monitor, Plus, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportWorkstationsPage() {
  const { workstations, loading, error, registerWorkstation, updateWorkstationStatus } =
    useItSupportStore();
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [assetTag, setAssetTag] = useState('');
  const [hostname, setHostname] = useState('');
  const [labOrLocation, setLabOrLocation] = useState('');
  const [osVersion, setOsVersion] = useState('Ubuntu 24.04 LTS');
  const [ipAddress, setIpAddress] = useState('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetTag.trim() || !hostname.trim() || !labOrLocation.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await registerWorkstation({
        assetTag: assetTag.trim(),
        hostname: hostname.trim(),
        labOrLocation: labOrLocation.trim(),
        osVersion: osVersion.trim(),
        ipAddress: ipAddress.trim() || undefined,
      });
      setFeedback('Workstation terminal registered in PostgreSQL.');
      setIsAdding(false);
      setAssetTag('');
      setHostname('');
      setLabOrLocation('');
      setIpAddress('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to register workstation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Endpoint Registry · it_workstation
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
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isAdding ? 'Cancel' : 'Register Workstation'}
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
          <form onSubmit={handleRegister} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input placeholder="Asset Tag (e.g. WS-LAB1-01)" value={assetTag} onChange={(e) => setAssetTag(e.target.value)} required />
            <Input placeholder="Hostname (e.g. lab1-pc01.local)" value={hostname} onChange={(e) => setHostname(e.target.value)} required />
            <Input placeholder="Lab / Office Location" value={labOrLocation} onChange={(e) => setLabOrLocation(e.target.value)} required />
            <Input placeholder="OS Version" value={osVersion} onChange={(e) => setOsVersion(e.target.value)} required />
            <Input placeholder="IP Address (optional)" value={ipAddress} onChange={(e) => setIpAddress(e.target.value)} />
            <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
              {submitting ? 'Saving...' : 'Save Workstation'}
            </Button>
          </form>
        </Card>
      )}

      <Card className="bg-white border-slate-200 shadow-sm overflow-x-auto">
        {loading && workstations.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading workstations from PostgreSQL...</span>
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
              {workstations.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Monitor className="w-4 h-4 text-[#0C3B2E]" />
                      <span>{w.assetTag}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">{w.hostname}</p>
                  </td>
                  <td className="py-3 px-4">{w.labOrLocation}</td>
                  <td className="py-3 px-4 text-slate-600">
                    {w.osVersion} {w.ipAddress ? `(${w.ipAddress})` : ''}
                  </td>
                  <td className="py-3 px-4">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
                      {w.status}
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
