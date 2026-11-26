'use client';

import React, { useState, useEffect } from 'react';
import {
  User,
  ShieldCheck,
  Phone,
  Lock,
  Save,
  CheckCircle,
  AlertCircle,
  KeyRound,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';
import { extractApiError } from '@/components/registrar/types';

export default function ParentProfilePage() {
  const { profile, updateProfile, wards } = useParentStore();

  const [phone, setPhone] = useState(profile.phone);
  const [occupation, setOccupation] = useState(profile.occupation || '');
  const [preferredChannel, setPreferredChannel] = useState<'SMS' | 'EMAIL' | 'PORTAL'>(
    (profile.preferredChannel as any) || 'EMAIL',
  );
  const [isSaved, setIsSaved] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [busyPw, setBusyPw] = useState(false);

  useEffect(() => {
    setPhone(profile.phone || '');
    setOccupation(profile.occupation || '');
    setPreferredChannel((profile.preferredChannel as any) || 'EMAIL');
  }, [profile.phone, profile.occupation, profile.preferredChannel]);

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await updateProfile(phone, '', profile.addressSubcity || '', '', preferredChannel, occupation);
    if (ok) {
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 3000);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess(false);

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 12) {
      setPasswordError('New password must contain at least 12 characters with uppercase, lowercase, number, and symbol.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setBusyPw(true);
    try {
      const res = await fetch('/api/v1/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setPasswordError(extractApiError(json, 'Unable to change password.'));
        return;
      }
      setPasswordSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } finally {
      setBusyPw(false);
    }
  };

  const verifiedWards = wards.filter((w) => w.verificationStatus === 'Verified');

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Parent / Legal Guardian Official Profile & Security Settings"
      />

      <Card className="p-6 bg-white border-stitch-border flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#0C3B2E] text-white flex items-center justify-center text-lg font-bold">
            {(profile.firstName || 'G')[0]}{(profile.lastName || '')[0] || ''}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{profile.fullName || 'Guardian'}</h1>
              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" /> {profile.accountStatus || 'Active'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Username: <span className="font-mono font-bold">{profile.username}</span> · Email: {profile.email} · National ID: {profile.nationalIdNumber || '—'}
            </p>
          </div>
        </div>
        <div className="text-xs text-slate-600 font-semibold">
          {verifiedWards.length} Verified Student(s)
        </div>
      </Card>

      {isSaved && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Guardian profile saved directly to PostgreSQL.</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
        <Card className="lg:col-span-2 p-6 bg-white border-stitch-border space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b pb-3">
            <Phone className="w-4 h-4 text-[#0C3B2E]" />
            <span>Guardian Contact Preferences</span>
          </h2>
          <form onSubmit={handleSaveContact} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="font-bold block mb-1">Primary Phone</label>
                <input type="text" required value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="font-bold block mb-1">Occupation</label>
                <input type="text" value={occupation} onChange={(e) => setOccupation(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="font-bold block mb-1">Preferred Notification Channel</label>
                <select value={preferredChannel} onChange={(e) => setPreferredChannel(e.target.value as any)} className="w-full p-2 rounded-lg border border-slate-300 bg-white">
                  <option value="EMAIL">EMAIL</option>
                  <option value="SMS">SMS</option>
                  <option value="PORTAL">PORTAL</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Address</label>
                <input type="text" disabled value={profile.addressSubcity || 'Registered Address'} className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-500" />
              </div>
            </div>
            <Button type="submit" className="bg-[#0C3B2E] text-white font-bold">
              <Save className="w-3.5 h-3.5 mr-1.5" /> Save Contact Profile
            </Button>
          </form>
        </Card>

        <Card className="p-6 bg-white border-stitch-border space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b pb-3">
            <KeyRound className="w-4 h-4 text-[#0C3B2E]" />
            <span>Change Password</span>
          </h2>

          {passwordError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}
          {passwordSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <span>Password updated cleanly in PostgreSQL.</span>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <div>
              <label className="font-bold block mb-1">Current Password</label>
              <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-bold block mb-1">New Password (12+ chars)</label>
              <input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-bold block mb-1">Confirm New Password</label>
              <input type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300" />
            </div>
            <Button type="submit" disabled={busyPw} className="w-full bg-[#0C3B2E] text-white font-bold">
              <Lock className="w-3.5 h-3.5 mr-1" /> {busyPw ? 'Updating...' : 'Update Password'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
