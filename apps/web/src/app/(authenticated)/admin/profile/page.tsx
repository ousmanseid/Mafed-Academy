'use client';

import React, { useState } from 'react';
import {
  User,
  Shield,
  Briefcase,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Building,
  CheckCircle,
  BellRing,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';

export default function AdministratorProfilePage() {
  const { profile, updateProfile } = useAdminStore();
  const [isEditing, setIsEditing] = useState(false);
  const [phone, setPhone] = useState(profile.phone);
  const [email, setEmail] = useState(profile.email);
  const [officeLocation, setOfficeLocation] = useState(profile.officeLocation);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({ phone, email, officeLocation });
    setIsEditing(false);
    setNotice('This action is not connected to a live service. No live record was updated.');
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <User className="w-4 h-4" />
          <span>ACT-02 · System & Operational Administration Directorate</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Administrator Official Credentials & Operational Scope
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Authoritative institutional identity, operations oversight, and statutory boundary of authority
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Credentials Card */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#08261E] border border-white/20 text-[#D99B26] flex items-center justify-center font-serif font-black text-2xl shadow-md">
              {profile.fullName ? profile.fullName.charAt(0).toUpperCase() : 'N/A'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">{profile.fullName}</h2>
                <span className="px-2 py-0.5 rounded-full bg-stitch-gold/20 text-stitch-gold-900 text-[10px] font-bold">
                  {profile.staffId}
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium mt-0.5">{profile.roleTitle}</p>
              <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1 flex-wrap">
                <span className="flex items-center gap-1">
                  <Briefcase className="w-3.5 h-3.5 text-stitch-gold" />
                  {profile.department}
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-stitch-gold" />
                  {profile.academicYear}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsEditing(!isEditing)}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold self-start sm:self-center"
          >
            {isEditing ? 'Cancel Edit' : 'Edit Contact Info'}
          </button>
        </div>

        {isEditing ? (
          <form onSubmit={handleSave} className="mt-6 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Office Location</label>
                <input
                  type="text"
                  value={officeLocation}
                  onChange={(e) => setOfficeLocation(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="submit"
                className="px-4 py-2 bg-stitch-primary text-white rounded-lg font-bold hover:bg-stitch-primary-600 shadow-sm"
              >
                Save Changes
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Official Email
              </span>
              <div className="flex items-center gap-2 text-slate-800 font-semibold">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>{profile.email}</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Official Phone
              </span>
              <div className="flex items-center gap-2 text-slate-800 font-semibold font-mono">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                <span>{profile.phone}</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Office Location
              </span>
              <div className="flex items-center gap-2 text-slate-800 font-semibold">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span className="truncate">{profile.officeLocation}</span>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Authority Boundary Card (UP-2) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-6 bg-white border-stitch-border">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
            <Building className="w-4 h-4 text-stitch-gold-700" />
            <span>Authorized Operational Jurisdiction</span>
          </h3>
          <div className="mt-4 space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Academic Master Data & Program Course Catalog (MOD-02)</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Campus Facilities, Labs & Room Booking Approvals (MOD-10)</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Master Section Timetables & Bell Schedule Parity (MOD-04)</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Institutional Broadcasts & Circular Notices Dispatch (MOD-13)</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Staff Asset Issuance & Equipment Inventory (MOD-12)</span>
            </div>
          </div>
        </Card>

        <Card className="p-6 bg-white border-stitch-border">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
            <Shield className="w-4 h-4 text-stitch-gold-700" />
            <span>Statutory Boundaries & Restrictions</span>
          </h3>
          <div className="mt-4 space-y-2 text-xs text-slate-600">
            <p>
              Under MAFED SMIS Institutional Governance:
            </p>
            <ul className="space-y-2 list-disc list-inside">
              <li>
                <strong>Academic Marks & Grades:</strong> Strictly restricted to Teachers (`ACT-08`), Department Heads (`ACT-09`), and Registrars (`ACT-04`).
              </li>
              <li>
                <strong>Financial Ledger & Fees:</strong> Strictly restricted to Accountants (`ACT-07`) and School Director (`ACT-03`).
              </li>
              <li>
                <strong>Global Security Keys & Audit Logs:</strong> Strictly restricted to Super Administrator (`ACT-01`).
              </li>
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
}
