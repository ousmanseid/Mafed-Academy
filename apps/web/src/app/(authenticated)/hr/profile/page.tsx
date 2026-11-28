'use client';

import React, { useState, useEffect } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  User,
  Building,
  Phone,
  Mail,
  ShieldCheck,
  Award,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrProfilePage() {
  const { profile, loading, error, updateProfile } = useHrStore();
  const [phone, setPhone] = useState(profile.phone);
  const [officeLocation, setOfficeLocation] = useState(profile.officeLocation);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setPhone(profile.phone);
    setOfficeLocation(profile.officeLocation);
  }, [profile.phone, profile.officeLocation]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await updateProfile(phone, officeLocation);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save HR contact details.');
    } finally {
      setSaving(false);
    }
  };

  const initials = (profile.fullName || 'HR')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();

  return (
    <div className="space-y-8 max-w-4xl mx-auto pb-12">
      {/* Page Header */}
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
          HR Officer Identity · ACT-06
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Human Resources Administrator Profile
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Personal account identity, campus dispatch information, and role permission matrix.
        </p>
      </div>

      {savedSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>HR Officer contact settings persisted to PostgreSQL.</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      {/* Identity Overview Card */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center gap-6">
        <div className="w-20 h-20 rounded-2xl bg-[#0C3B2E] text-white flex items-center justify-center font-serif font-black text-2xl shrink-0 shadow-sm">
          {loading && !profile.fullName ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : (
            initials
          )}
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-serif font-black text-slate-900">
              {profile.fullName || 'Loading profile...'}
            </h2>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#0C3B2E] border border-emerald-200">
              {profile.staffId || 'ACT-06'}
            </span>
          </div>
          <p className="text-sm font-medium text-slate-600">
            {profile.roleTitle} · {profile.department}
          </p>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-2">
            <span className="flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#D99B26]" />
              Tenure Start: {profile.tenureStartYear}
            </span>
            <span className="flex items-center gap-1.5">
              <Building className="w-3.5 h-3.5 text-slate-400" />
              {profile.officeLocation || 'Unassigned Campus Office'}
            </span>
          </div>
        </div>
      </Card>

      {/* Contact Update Form */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
          <User className="w-4 h-4 text-[#0C3B2E]" />
          <span>Contact &amp; Dispatch Settings</span>
        </h3>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Official School Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input value={profile.email} disabled className="pl-9 bg-slate-50 text-slate-500" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Direct Phone Extension</label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="pl-9" />
              </div>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Primary Campus Office Location</label>
            <Input value={officeLocation} onChange={(e) => setOfficeLocation(e.target.value)} />
          </div>
          <div className="pt-2">
            <Button
              type="submit"
              disabled={saving}
              className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 font-bold text-xs px-5 cursor-pointer"
            >
              {saving ? 'Updating...' : 'Update Contact Details'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Security & RBAC Boundaries */}
      <Card className="p-6 bg-slate-50 border-slate-200">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-[#0C3B2E]" />
          <span>Active Authorizations &amp; BR-021 Governance Boundaries</span>
        </h3>
        <ul className="space-y-2 text-xs text-slate-600 list-disc pl-5">
          <li>Authorized to register new academic and non-academic staff profiles in MOD-11.</li>
          <li>Authorized to publish job vacancies, track candidates, log interviews, and approve/deny faculty leave requests.</li>
          <li>Restricted under <strong>BR-021</strong>: Final hiring offers and Director-level academic appointments require School Director authorization.</li>
        </ul>
      </Card>
    </div>
  );
}
