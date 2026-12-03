'use client';

import React, { useState } from 'react';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import {
  User,
  ShieldCheck,
  Building,
  Mail,
  Phone,
  Calendar,
  CheckCircle2,
  Save,
  Award,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function AdmissionsProfilePage() {
  const { profile, updateProfile } = useAdmissionsStore();
  const [phone, setPhone] = useState(profile.phone);
  const [officeLocation, setOfficeLocation] = useState(profile.officeLocation);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateProfile(phone, officeLocation);
      setSavedSuccess(true);
    } catch {
      setSavedSuccess(false);
    }
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Staff Credentials · ACT-05
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Admissions Officer Profile & Authority Notice
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authoritative staff record, contact coordinates, and statutory intake jurisdiction notice.
          </p>
        </div>
      </div>

      {savedSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Staff profile contact information updated successfully.</span>
        </div>
      )}

      {/* Staff Record Card */}
      <Card className="p-8 bg-white border border-slate-200/80 rounded-3xl shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 pb-6 border-b border-slate-100">
          <div className="w-24 h-24 rounded-3xl bg-[#0C3B2E] text-[#D99B26] font-serif font-black text-3xl flex items-center justify-center border-4 border-emerald-50 shadow-md shrink-0">
            {profile.fullName ? profile.fullName.charAt(0).toUpperCase() : 'N/A'}
          </div>

          <div className="space-y-2 text-center sm:text-left flex-1">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-2xl font-serif font-black text-slate-900">
                  {profile.fullName}
                </h2>
                <span className="text-xs font-bold text-[#0C3B2E] block mt-0.5">
                  {profile.roleTitle}
                </span>
              </div>
              <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full w-fit mx-auto sm:mx-0">
                Staff ID: {profile.staffId}
              </span>
            </div>

            <p className="text-xs text-slate-600 flex items-center gap-2 justify-center sm:justify-start">
              <Building className="w-4 h-4 text-slate-400 shrink-0" />
              <span>{profile.department}</span>
            </p>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1 justify-center sm:justify-start">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Tenure Start: {profile.tenureStartYear}
              </span>
              <span className="flex items-center gap-1.5 font-mono text-[#0C3B2E]">
                Campaign: {profile.activeCampaignRef}
              </span>
            </div>
          </div>
        </div>

        {/* Boundary of Authority / Statutory Duty */}
        <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100 space-y-2 text-xs text-slate-700">
          <div className="flex items-center gap-2 text-[#0C3B2E] font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>Statutory Authority & Pre-Enrollment Boundary (ACT-05)</span>
          </div>
          <p className="text-slate-600 leading-relaxed text-[11px]">
            The Admissions Officer manages pre-enrollment admissions intake, document authenticity verification
            (UC-06), entrance examination coordination (REQ-ADM-04), transfer clearance validation (WF-02, BR-010),
            and offer recommendations (UC-08).
            <br />
            <strong>Strict Boundary:</strong> Permanent Student ID numbers (STD-2026-XXXX) and official matriculated
            enrollment can only be confirmed by the <strong>Registrar (ACT-04)</strong>. Tuition billing and payment
            reconciliations remain exclusively with the <strong>Accountant (ACT-07)</strong>.
          </p>
        </div>

        {/* Contact Coordinates Form */}
        <form onSubmit={handleSave} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Institutional Email Address
              </label>
              <Input
                value={profile.email}
                disabled
                className="bg-slate-50 rounded-xl text-xs text-slate-500 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Admissions Counter Telephone Line
              </label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                className="bg-white rounded-xl text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Office & Desk Location
            </label>
            <Input
              value={officeLocation}
              onChange={(e) => setOfficeLocation(e.target.value)}
              required
              className="bg-white rounded-xl text-xs"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-5 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Save className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>Save Contact Updates</span>
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
