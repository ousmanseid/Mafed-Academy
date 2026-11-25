'use client';

import React, { useState } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import {
  User,
  ShieldCheck,
  Building,
  Mail,
  Phone,
  Award,
  GraduationCap,
  Calendar,
  CheckCircle2,
  FileSignature,
  Save,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function DirectorProfilePage() {
  const { profile, updateProfile } = useDirectorStore();

  const [phone, setPhone] = useState(profile.phone);
  const [statement, setStatement] = useState(profile.executiveStatement);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile(phone, statement);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Executive Credentials · ACT-03
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Director Executive Profile & Authority Notice
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Authoritative leadership credentials, Board of Trustees appointment, and executive jurisdiction.
          </p>
        </div>
      </div>

      {savedSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>This action is not connected to a live service. No live record was updated.</span>
        </div>
      )}

      {/* Leadership Profile Card */}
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
                  {profile.title}
                </span>
              </div>
              <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full w-fit mx-auto sm:mx-0">
                Appointment on file
              </span>
            </div>

            <p className="text-xs text-slate-600 flex items-center gap-2 justify-center sm:justify-start">
              <GraduationCap className="w-4 h-4 text-slate-400 shrink-0" />
              <span>{profile.highestDegree}</span>
            </p>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1 justify-center sm:justify-start">
              <span className="flex items-center gap-1.5">
                <Building className="w-3.5 h-3.5 text-slate-400" />
                {profile.officeLocation}
              </span>
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Appointed: July 2018 (8th Academic Year)
              </span>
            </div>
          </div>
        </div>

        {/* Boundary of Authority / Executive Mandate */}
        <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100 space-y-2 text-xs text-slate-700">
          <div className="flex items-center gap-2 text-[#0C3B2E] font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>Statutory Executive Jurisdiction (ACT-03)</span>
          </div>
          <p className="text-slate-600 leading-relaxed text-[11px]">
            The School Director exercises chief executive authority over school operations, academic curriculum
            compliance, leadership appointments (WF-13), appellate disciplinary determinations (WF-14),
            post-publication mark adjustments (IC-06), and authoritative community circulars (COM-01).
            Direct day-to-day scholastic record management is delegated to Department Heads (ACT-09) and
            Registrars (ACT-04).
          </p>
        </div>

        {/* Editable Executive Statement & Office Contacts */}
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
                Executive Office Direct Line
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
              Executive Statement / Annual Institutional Vision
            </label>
            <textarea
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              rows={3}
              required
              className="w-full p-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-hidden"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-5 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Save className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>Save Profile Updates</span>
            </Button>
          </div>
        </form>

        {/* Digital Signature Specimen */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <FileSignature className="w-4 h-4 text-emerald-700" />
            <span>Digital Cryptographic Signature Specimen: <strong>Awaiting assignment</strong></span>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            Hash: SHA256:7a4f91b...3e09
          </span>
        </div>
      </Card>
    </div>
  );
}
