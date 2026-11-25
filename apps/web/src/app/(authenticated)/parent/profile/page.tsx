'use client';

import React, { useState } from 'react';
import {
  User,
  ShieldCheck,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  Bell,
  Lock,
  Save,
  CheckCircle,
  GraduationCap,
  Clock,
  AlertCircle,
  FileText,
  KeyRound,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentProfilePage() {
  const { profile, updateProfile, wards } = useParentStore();

  // Contact form state
  const [phone, setPhone] = useState(profile.phone);
  const [secondaryPhone, setSecondaryPhone] = useState(profile.secondaryPhone || '');
  const [addressSubcity, setAddressSubcity] = useState(profile.addressSubcity);
  const [addressHouseNo, setAddressHouseNo] = useState(profile.addressHouseNo);
  const [preferredChannel, setPreferredChannel] = useState<'SMS' | 'EMAIL' | 'BOTH'>(
    profile.preferredChannel
  );
  const [isSaved, setIsSaved] = useState(false);

  // Password update state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile(phone, secondaryPhone, addressSubcity, addressHouseNo, preferredChannel);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3500);
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess(false);

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError('New password must contain at least 8 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    // Simulate password change
    setPasswordSuccess(true);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setTimeout(() => setPasswordSuccess(false), 4000);
  };

  const verifiedWards = wards.filter((w) => w.verificationStatus === 'Verified');
  const pendingWards = wards.filter((w) => w.verificationStatus !== 'Verified');

  return (
    <div className="space-y-6">
      {/* Authority Banner */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent / Legal Guardian Official Custodianship & Profile Registry"
      />

      {/* Profile Header */}
      <div className="bg-emerald-950/40 p-6 rounded-2xl border border-emerald-800/40 backdrop-blur-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-800 flex items-center justify-center text-white text-2xl font-bold shadow-lg border border-emerald-400/40">
            {profile.firstName[0]}
            {profile.lastName[0]}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-white tracking-tight">{profile.fullName}</h1>
              <span className="inline-flex items-center gap-1 bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 px-2.5 py-0.5 rounded-full text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified Guardian
              </span>
            </div>
            <p className="text-emerald-300/80 text-sm mt-0.5">
              Relationship: <strong className="text-white">{profile.relationshipType}</strong> • National ID:{' '}
              <span className="font-mono text-emerald-200">{profile.nationalIdNumber}</span>
            </p>
          </div>
        </div>

        <div className="bg-emerald-900/40 px-4 py-2 rounded-xl border border-emerald-700/50 text-right">
          <div className="text-[11px] text-emerald-400 font-semibold uppercase tracking-wider">
            Verified Wards Under Care
          </div>
          <div className="text-lg font-bold text-white mt-0.5">{verifiedWards.length} Scholars</div>
        </div>
      </div>

      {isSaved && (
        <div className="bg-emerald-500/20 border border-emerald-500/50 text-emerald-200 p-4 rounded-xl flex items-center gap-3 animate-fade-in">
          <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-sm">
            Contact information and communication channels updated successfully. Verified records synchronized.
          </span>
        </div>
      )}

      {/* Main Grid: Details + Wards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Editable Contact & Location (2 Cols) */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-6 rounded-2xl space-y-5">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <User className="w-5 h-5 text-emerald-400" />
              <span>Personal & Employment Record (Immutable Institutional Record)</span>
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="bg-emerald-900/30 p-3.5 rounded-xl border border-emerald-800/40">
                <div className="text-xs text-emerald-400 font-medium">Full Name (Per National Kebele ID)</div>
                <div className="text-white font-semibold mt-1">{profile.fullName}</div>
              </div>

              <div className="bg-emerald-900/30 p-3.5 rounded-xl border border-emerald-800/40">
                <div className="text-xs text-emerald-400 font-medium">National Identification Number</div>
                <div className="text-white font-mono font-semibold mt-1">{profile.nationalIdNumber}</div>
              </div>

              <div className="bg-emerald-900/30 p-3.5 rounded-xl border border-emerald-800/40">
                <div className="text-xs text-emerald-400 font-medium">Profession / Occupation</div>
                <div className="text-white font-semibold mt-1 flex items-center gap-1.5">
                  <Briefcase className="w-4 h-4 text-emerald-400" />
                  {profile.occupation}
                </div>
              </div>

              <div className="bg-emerald-900/30 p-3.5 rounded-xl border border-emerald-800/40">
                <div className="text-xs text-emerald-400 font-medium">Current Employer / Organization</div>
                <div className="text-white font-semibold mt-1">{profile.employer}</div>
              </div>
            </div>
          </Card>

          {/* Editable Contact Info Form */}
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-6 rounded-2xl space-y-5">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Phone className="w-5 h-5 text-emerald-400" />
              <span>Contact Channels & Residence (Editable)</span>
            </h2>

            <form onSubmit={handleSaveContact} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-emerald-300 mb-1.5">
                    Primary Phone (SMS Notifications & Emergency Contact)
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    className="w-full bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-300 mb-1.5">
                    Secondary / Alternate Phone
                  </label>
                  <input
                    type="text"
                    value={secondaryPhone}
                    onChange={(e) => setSecondaryPhone(e.target.value)}
                    placeholder="+251..."
                    className="w-full bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-emerald-300 mb-1.5">Sub-City Residence</label>
                  <input
                    type="text"
                    value={addressSubcity}
                    onChange={(e) => setAddressSubcity(e.target.value)}
                    required
                    className="w-full bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-300 mb-1.5">House / Apartment Number</label>
                  <input
                    type="text"
                    value={addressHouseNo}
                    onChange={(e) => setAddressHouseNo(e.target.value)}
                    required
                    className="w-full bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-300 mb-1.5">
                  Preferred Institutional Notification Channel
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {(['SMS', 'EMAIL', 'BOTH'] as const).map((ch) => (
                    <button
                      type="button"
                      key={ch}
                      onClick={() => setPreferredChannel(ch)}
                      className={`p-3 rounded-xl border text-xs font-semibold transition-all ${
                        preferredChannel === ch
                          ? 'bg-emerald-600 text-white border-emerald-400 shadow-md'
                          : 'bg-emerald-900/40 text-emerald-300 border-emerald-800 hover:border-emerald-700'
                      }`}
                    >
                      {ch === 'SMS' ? 'SMS Only' : ch === 'EMAIL' ? 'Email Only' : 'Both SMS & Email'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-6 py-2.5 rounded-xl flex items-center gap-2 shadow-md"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Contact Preferences</span>
                </Button>
              </div>
            </form>
          </Card>

          {/* Security & Password Update */}
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-6 rounded-2xl space-y-5">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-400" />
              <span>Portal Security & Password Credential</span>
            </h2>

            {passwordSuccess && (
              <div className="bg-emerald-500/20 border border-emerald-500/50 text-emerald-200 p-3.5 rounded-xl text-xs flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Your portal security password has been updated securely.</span>
              </div>
            )}

            {passwordError && (
              <div className="bg-rose-500/20 border border-rose-500/50 text-rose-200 p-3.5 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-emerald-300 mb-1.5">
                  Current Portal Password
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password..."
                  className="w-full bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-emerald-300 mb-1.5">
                    New Secure Password (Min 8 characters)
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password..."
                    className="w-full bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-300 mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password..."
                    className="w-full bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  type="submit"
                  className="bg-amber-600 hover:bg-amber-500 text-white font-semibold px-6 py-2.5 rounded-xl flex items-center gap-2 shadow-md"
                >
                  <Lock className="w-4 h-4" />
                  <span>Update Password</span>
                </Button>
              </div>
            </form>
          </Card>
        </div>

        {/* Right Column: Custodianship Status & Wards Overview */}
        <div className="space-y-6">
          {/* Verified Wards List */}
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-5 rounded-2xl space-y-4">
            <h3 className="text-white font-semibold flex items-center gap-2 text-sm">
              <GraduationCap className="w-4 h-4 text-emerald-400" />
              <span>Verified Custodianship Registry</span>
            </h3>

            <div className="space-y-3">
              {verifiedWards.map((ward) => (
                <div
                  key={ward.studentCode}
                  className="p-3.5 rounded-xl bg-emerald-900/40 border border-emerald-700/40 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">{ward.fullName}</span>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full font-semibold">
                      Verified
                    </span>
                  </div>
                  <div className="text-xs text-emerald-300 font-mono">
                    ID: {ward.studentCode} • {ward.grade}
                  </div>
                  <div className="text-[11px] text-emerald-400/80">
                    Campus: {ward.campus} • Homeroom: {ward.homeroomTeacher}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1 border-t border-emerald-800/50 text-[10px] text-emerald-300">
                    <CheckCircle className="w-3 h-3 text-emerald-400" />
                    <span>Academic & Finance Clearance Granted</span>
                  </div>
                </div>
              ))}

              {pendingWards.map((ward) => (
                <div
                  key={ward.studentCode}
                  className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-700/40 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-amber-200">{ward.fullName}</span>
                    <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Pending Registrar Verification
                    </span>
                  </div>
                  <div className="text-xs text-amber-300/80 font-mono">
                    ID: {ward.studentCode} • {ward.grade}
                  </div>
                  <div className="text-[11px] text-amber-400/70">
                    Status: Documents queued for Registrar verification (IC-04 Gate)
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Guardian Charter & Code of Conduct */}
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-5 rounded-2xl space-y-3">
            <h3 className="text-white font-semibold flex items-center gap-2 text-sm">
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>Parent & Guardian Institutional Charter</span>
            </h3>
            <p className="text-xs text-emerald-300/80 leading-relaxed">
              MAFED Academy actively partners with parents and guardians to foster academic rigor, discipline, and moral excellence.
            </p>
            <div className="space-y-1.5 text-xs text-emerald-300 pt-2 border-t border-emerald-800/40">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Attendance Monitoring (85% Exam Gate)</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Timely Monthly Tuition Remittance</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Parent-Teacher Conference Engagement</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
