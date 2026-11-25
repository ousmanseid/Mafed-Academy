'use client';

import React, { useState } from 'react';
import {
  User,
  ShieldCheck,
  Award,
  Phone,
  Mail,
  MapPin,
  Lock,
  Save,
  CheckCircle,
  AlertCircle,
  FileText,
  KeyRound,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';

export default function RegistrarProfilePage() {
  const { profile, updateProfile } = useRegistrarStore();

  const [phone, setPhone] = useState(profile.phone);
  const [officeRoom, setOfficeRoom] = useState(profile.officeRoom);
  const [isSaved, setIsSaved] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile(phone, officeRoom);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess(false);

    if (!currentPassword) {
      setPasswordError('Please provide current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Password confirmation does not match.');
      return;
    }

    setPasswordSuccess(true);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setTimeout(() => setPasswordSuccess(false), 3500);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <User className="w-4 h-4" />
            <span>Chief of Academic Records Profile & Official Seal · ACT-04</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Registrar Profile & Seal Authority
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Institutional credentials, authorized electronic signatures, and contact channels
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Custodian of the official school academic seal, matriculation registry, and institutional grade transcripts."
      />

      {isSaved && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 shadow-xs">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Registrar contact and office room updated successfully.</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Profile Card & Edit Forms (2 Cols) */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-5">
            <div className="flex items-center gap-4 pb-4 border-b border-slate-100">
              <div className="w-16 h-16 rounded-2xl bg-stitch-primary text-white flex items-center justify-center font-bold text-2xl shadow-md border-2 border-stitch-gold">
                MB
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">{profile.fullName}</h2>
                <div className="text-xs text-stitch-gold-700 font-semibold">{profile.roleTitle}</div>
                <div className="text-[11px] text-slate-500 font-mono mt-0.5">Staff ID: {profile.staffId}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Institutional Email</span>
                <span className="font-semibold text-slate-800 font-mono mt-0.5 block">{profile.email}</span>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Official Seal Certificate #</span>
                <span className="font-bold text-stitch-primary font-mono mt-0.5 block">{profile.officialSealNumber}</span>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Primary Campus Office</span>
                <span className="font-semibold text-slate-800 mt-0.5 block">{profile.campus}</span>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Accreditation Oversight</span>
                <span className="font-semibold text-slate-800 mt-0.5 block">{profile.accreditationAuthority}</span>
              </div>
            </div>
          </Card>

          {/* Contact Update Form */}
          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
              <Phone className="w-4 h-4 text-stitch-gold-700" />
              <span>Office Location & Official Telephone</span>
            </h3>

            <form onSubmit={handleSaveContact} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Official Direct Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Office Physical Room</label>
                  <input
                    type="text"
                    value={officeRoom}
                    onChange={(e) => setOfficeRoom(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button type="submit" className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs px-5">
                  <Save className="w-4 h-4 mr-1.5" />
                  Save Office Details
                </Button>
              </div>
            </form>
          </Card>

          {/* Password Update */}
          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
              <KeyRound className="w-4 h-4 text-stitch-gold-700" />
              <span>Credential & Security Password</span>
            </h3>

            {passwordSuccess && (
              <div className="p-3 bg-emerald-50 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Password updated successfully.</span>
              </div>
            )}

            {passwordError && (
              <div className="p-3 bg-rose-50 text-rose-800 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Current Password</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 characters..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Confirm New Password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button type="submit" className="bg-amber-600 hover:bg-amber-700 text-white text-xs px-5">
                  <Lock className="w-4 h-4 mr-1.5" />
                  Update Security Password
                </Button>
              </div>
            </form>
          </Card>
        </div>

        {/* Right Column: Seal Authority Card */}
        <div className="space-y-6">
          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Award className="w-4 h-4 text-stitch-gold-700" />
              <span>Official Institutional Seal</span>
            </h3>

            <div className="p-5 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-300 text-center space-y-3">
              <div className="w-16 h-16 rounded-full border-4 border-stitch-primary mx-auto flex items-center justify-center text-stitch-primary font-serif font-black text-2xl shadow-inner">
                MAF
              </div>
              <div>
                <div className="font-serif font-bold text-slate-900 text-sm">MAFED ACADEMY</div>
                <div className="text-[10px] text-slate-500 font-mono tracking-wider">OFFICIAL REGISTRAR SEAL</div>
                <div className="text-xs font-mono font-bold text-stitch-primary mt-1">{profile.officialSealNumber}</div>
              </div>
              <div className="text-[10px] text-slate-400">
                Cryptographically bound to verified graduation diplomas, leaving certificates, and transcripts
              </div>
            </div>
          </Card>

          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-3 text-xs text-slate-600">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Registrar Code of Ethics</span>
            </h3>
            <div className="space-y-1.5 text-[11px] leading-relaxed">
              <p>• Immutable integrity of student marks snapshots (IC-06).</p>
              <p>• Strict guardian legal verification before disclosure of minor scholar records (IC-04).</p>
              <p>• Non-recyclable permanent student IDs (IC-01).</p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
