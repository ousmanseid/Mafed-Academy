'use client';

import React from 'react';
import Link from 'next/link';
import {
  User,
  ArrowLeft,
  Shield,
  ShieldCheck,
  CheckCircle,
  KeyRound,
  Award,
  Briefcase,
  Building,
  Phone,
  Mail,
  Wrench,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { IT_SUPPORT_PROFILE } from '@/lib/itsupport-data';

export default function ItSupportProfilePage() {
  const profile = IT_SUPPORT_PROFILE;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/it-support" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>IT Support Workspace</span>
            </Link>
            <span>/</span>
            <span>Technician Dossier</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            IT Support Specialist Operational Profile
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Institutional credentials, technical clearance tier, assigned field diagnostic kits, and boundary of authority
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>MFA Hardware Enrolled</span>
          </span>
        </div>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_14}
        customNotice="IT Support Specialist Governance Boundary: First-tier hardware diagnostics, campus LAN/WLAN operations, workstation maintenance, and supervised credential/MFA resets (SC-05). Strictly prohibited from modifying database schemas, cryptographic master vault keys, academic grades, or financial ledgers (BR-030)."
      />

      {/* Primary Identity Card */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-100 gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-stitch-primary text-white flex items-center justify-center font-bold text-2xl shadow-md border-2 border-stitch-gold-700">
              HT
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-extrabold text-slate-900">{profile.fullName}</h2>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
                  {profile.actorCode}
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium mt-0.5">{profile.roleTitle}</p>
              <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                <span className="font-mono">{profile.staffId}</span>
                <span>•</span>
                <span>{profile.clearanceLevel}</span>
              </div>
            </div>
          </div>

          <div className="flex sm:flex-col items-end justify-between sm:justify-center gap-1 text-right">
            <span className="text-[10px] uppercase font-bold text-slate-400">Supervisor:</span>
            <span className="text-xs font-bold text-slate-800">{profile.reportingOfficer}</span>
          </div>
        </div>

        {/* Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mt-6 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Username</span>
            <span className="font-mono font-bold text-slate-900">{profile.username}</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Institutional Email</span>
            <span className="font-mono text-slate-900 font-medium">{profile.institutionalEmail}</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Internal Phone Ext.</span>
            <span className="font-medium text-slate-900">{profile.campusPhoneExt}</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Office Location</span>
            <span className="font-medium text-slate-900">{profile.officeLocation}</span>
          </div>
        </div>
      </Card>

      {/* Assigned Diagnostic Hardware & Professional Certifications */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-6 bg-white border-stitch-border space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Wrench className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">Assigned Diagnostic Toolkits & Hardware</h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-700">
            {profile.assignedKits.map((kit, idx) => (
              <li key={idx} className="flex items-start gap-2 p-2 rounded-lg bg-slate-50 border border-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{kit}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-6 bg-white border-stitch-border space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Award className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">Industry Credentials & Certifications</h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-700">
            {profile.certifications.map((cert, idx) => (
              <li key={idx} className="flex items-start gap-2 p-2 rounded-lg bg-slate-50 border border-slate-100">
                <ShieldCheck className="w-4 h-4 text-stitch-primary shrink-0 mt-0.5" />
                <span>{cert}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
