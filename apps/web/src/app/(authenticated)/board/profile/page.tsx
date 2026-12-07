'use client';

import React from 'react';
import Link from 'next/link';
import {
  User,
  ArrowLeft,
  Shield,
  ShieldCheck,
  CheckCircle,
  Building,
  Scale,
  Award,
  FileCheck,
  Calendar,
  Layers,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { BOARD_MEMBER_PROFILE } from '@/lib/board-data';

export default function BoardProfilePage() {
  const profile = BOARD_MEMBER_PROFILE;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>School Board Executive Review</span>
            </Link>
            <span>/</span>
            <span>Trustee Dossier</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            School Board Trustee & Governance Dossier
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Institutional trustee mandate, statutory committee assignments, fiduciary declaration, and governance boundaries
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Fiduciary Declaration on file</span>
          </span>
        </div>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_15}
        customNotice="Board Member Read-Only Authority: Strategic institutional oversight, fiduciary review, and regulatory standing. Modification of individual student, employee, or financial ledger records is strictly disabled (BR-030)."
      />

      {/* Primary Identity Card */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-100 gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#07102E] text-stitch-gold flex items-center justify-center font-bold text-2xl shadow-md border-2 border-stitch-gold">
              {profile.fullName ? profile.fullName.charAt(0).toUpperCase() : 'N/A'}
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
                <span>Mandate: <strong className="text-slate-700">{profile.termOfOffice}</strong></span>
                <span>•</span>
                <span>{profile.clearanceLevel}</span>
              </div>
            </div>
          </div>

          <div className="flex sm:flex-col items-end justify-between sm:justify-center gap-1 text-right">
            <span className="text-[10px] uppercase font-bold text-slate-400">Board Governance Title:</span>
            <span className="text-xs font-bold text-slate-800">{profile.boardRole}</span>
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
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Fiduciary Declaration</span>
            <span className="text-emerald-700 font-bold flex items-center gap-1">
              <CheckCircle className="w-3.5 h-3.5" />
              <span>Conflict declaration on file</span>
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Declaration Filing Date</span>
            <span className="font-medium text-slate-900">{profile.declarationDate}</span>
          </div>
        </div>
      </Card>

      {/* Committee Assignments */}
      <Card className="p-6 bg-white border-stitch-border space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <Scale className="w-4 h-4 text-stitch-gold-700" />
          <h3 className="text-sm font-bold text-slate-900">
            Statutory Board Standing Committee Assignments
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {profile.committeeAssignments.map((comm, idx) => (
            <div key={idx} className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-100">
              <CheckCircle className="w-4 h-4 text-stitch-primary shrink-0" />
              <span className="font-bold text-slate-800">{comm}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
