'use client';

import React, { useState, useEffect } from 'react';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { User, Mail, Phone, Building, ShieldCheck, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ItSupportProfilePage() {
  const { profile, loading, error, updateProfileContact } = useItSupportStore();
  const [phone, setPhone] = useState('');
  const [officeLocation, setOfficeLocation] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setPhone(profile.phone || '');
      setOfficeLocation(profile.officeLocation || '');
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await updateProfileContact(phone, officeLocation);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save contact details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
          IT Support Officer · ACT-14
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          IT Officer Profile &amp; Security Boundaries
        </h1>
      </div>

      {saved && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>IT Officer contact details saved in PostgreSQL.</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      <Card className="p-6 bg-white border-slate-200 shadow-sm">
        {loading && !profile ? (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading IT officer profile...</span>
          </div>
        ) : (
          <div className="space-y-1">
            <h2 className="text-xl font-serif font-black text-slate-900">
              {profile?.fullName || 'IT Support Officer'}
            </h2>
            <p className="text-sm text-slate-600">
              {profile?.roleTitle || 'IT Support Technician'} · {profile?.department || 'Information Technology'} ({profile?.staffId || 'ACT-14'})
            </p>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 pt-1">
              <Building className="w-3.5 h-3.5" /> {profile?.officeLocation || 'IT Helpdesk Center'}
            </p>
          </div>
        )}
      </Card>

      <Card className="p-6 bg-white border-slate-200 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
          <User className="w-4 h-4 text-[#0C3B2E]" />
          <span>Helpdesk Contact Info</span>
        </h3>
        <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Official Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={profile?.email || ''} disabled className="pl-9 bg-slate-50" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Support Extension</label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="pl-9" />
            </div>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Helpdesk Room / Office</label>
            <Input value={officeLocation} onChange={(e) => setOfficeLocation(e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <Button type="submit" disabled={saving} className="bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
              {saving ? 'Updating...' : 'Update Contact Details'}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-6 bg-slate-50 border-slate-200">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-2">
          <ShieldCheck className="w-4 h-4 text-[#0C3B2E]" />
          <span>SC-05 Technical Authority Boundaries</span>
        </h3>
        <ul className="text-xs text-slate-600 list-disc pl-5 space-y-1">
          <li>Authorized to triage helpdesk tickets, manage hardware/software inventory, and dispatch one-time recovery links for standard users.</li>
          <li>Prohibited under <strong>SC-05</strong> from viewing academic grades, financial invoices, or resetting Super Admin/Director/Auditor credentials.</li>
        </ul>
      </Card>
    </div>
  );
}
