'use client';

import React, { useState, useEffect } from 'react';
import {
  Shield,
  Mail,
  Phone,
  MapPin,
  CheckCircle,
  Lock,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';

export default function SuperAdminProfilePage() {
  const { profile, updateProfile } = useSuperAdminStore();
  const [isEditing, setIsEditing] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (profile) {
      setPhone(profile.phone || '');
      setEmail(profile.email || '');
      setDepartment(profile.department || '');
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await updateProfile({ phone, email, department });
    if (res?.success !== false) {
      setIsEditing(false);
      setNotice({ type: 'success', text: 'Super Administrator profile updated in database.' });
    } else {
      setNotice({ type: 'error', text: res?.message || res?.error || 'Failed to update profile.' });
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Shield className="w-4 h-4" />
          <span>ACT-01 · Primary Protected Super Administrator</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Super Administrator Official Profile &amp; Authority Boundary
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Database-backed Super Administrator identity, session metadata, and statutory technical boundaries
        </p>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#07102E] border border-white/20 text-[#DFB478] flex items-center justify-center font-serif font-black text-2xl shadow-md">
              {profile?.fullName ? profile.fullName.charAt(0).toUpperCase() : 'SA'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">{profile?.fullName || 'Loading profile...'}</h2>
                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-900 text-[10px] font-bold font-mono">
                  {profile?.actorCode || 'ACT-01'}
                </span>
                {profile?.isProtected && (
                  <span className="px-2 py-0.5 rounded-full bg-stitch-gold/20 text-stitch-gold-900 text-[10px] font-bold">
                    Protected Root
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 font-medium mt-0.5">{profile?.roleTitle || 'Super Administrator'}</p>
              <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1 flex-wrap">
                <span className="flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-stitch-gold" />
                  Username: {profile?.username || '—'}
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5 text-stitch-gold" />
                  Argon2id + HttpOnly Session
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
                <label className="block font-bold text-slate-700 mb-1">Department</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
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
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Root Email</span>
              <div className="flex items-center gap-2 text-slate-800 font-semibold">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>{profile?.email || '—'}</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Phone</span>
              <div className="flex items-center gap-2 text-slate-800 font-semibold font-mono">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                <span>{profile?.phone || '—'}</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Department</span>
              <div className="flex items-center gap-2 text-slate-800 font-semibold">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span className="truncate">{profile?.department || 'Executive Administration'}</span>
              </div>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-6 bg-white border-stitch-border">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
            <Lock className="w-4 h-4 text-stitch-gold-700" />
            <span>Root Technical Jurisdiction</span>
          </h3>
          <div className="mt-4 space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Provision, suspend, reactivate, and manage institutional actor accounts</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Audit trail review and immutable event verification (IC-14)</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Encrypted database snapshots &amp; disaster recovery verification (SC-15)</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Brute force mitigation &amp; account lockout clearance (SC-02)</span>
            </div>
          </div>
        </Card>

        <Card className="p-6 bg-white border-stitch-border">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
            <Shield className="w-4 h-4 text-stitch-gold-700" />
            <span>Technical Control Safeguard (BR-030)</span>
          </h3>
          <div className="mt-4 space-y-3 text-xs text-slate-600 leading-relaxed">
            <p>
              Under MAFED SMIS Institutional Regulation BR-030 (Separation of Administrative &amp; Academic Powers):
            </p>
            <ul className="space-y-1.5 list-disc list-inside">
              <li>
                <strong>Academic Grades &amp; Student Marks:</strong> Super Admin has zero unilateral modification privileges.
              </li>
              <li>
                <strong>Financial Ledger &amp; Fee Vouchers:</strong> Super Admin cannot originate or settle financial transactions.
              </li>
              <li>
                <strong>HR Employment Files:</strong> Confidential employee files remain strictly with the HR Officer (ACT-06).
              </li>
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
}
