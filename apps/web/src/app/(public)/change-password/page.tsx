'use client';

import { useT } from '@/lib/i18n';
import { LanguageSwitch } from '@/components/layout/language-switch';
import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { clearAuthMeCache, fetchAuthMe } from '@/lib/auth-me';
import { KeyRound, AlertCircle, CheckCircle2, Loader2, ArrowRight } from 'lucide-react';

export default function MandatoryChangePasswordPage() {
  const tr = useT();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [userName, setUserName] = useState('');
  const [dashboardUrl, setDashboardUrl] = useState('/admin/super');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetchAuthMe()
      .then((res) => {
        if (!res.ok) {
          router.replace('/login');
          return;
        }
        const data = res.data;
        if (data?.user) {
          setUserName(data.user.name || data.user.username);
          setDashboardUrl(data.user.dashboardUrl || '/dashboard');
        }
      })
      .finally(() => setLoading(false));
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword.length < 12) {
      setErrorMsg('New password must be at least 12 characters with upper/lower/number/special character.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Password confirmation does not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/auth/change-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || data.error?.message || data.error || 'Could not update password.');
        return;
      }
      clearAuthMeCache();
      setDone(true);
      setTimeout(() => router.replace(data.dashboardUrl || dashboardUrl), 1200);
    } catch {
      setErrorMsg('Failed to contact authentication server.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#162A63] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-white animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#162A63] flex flex-col justify-center items-center p-4">
      <LanguageSwitch dark className="mb-4" />
      <div className="w-full max-w-md bg-white rounded-[32px] shadow-2xl p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center mx-auto">
            <Image src="/images/mafed-crest.png" alt={tr('MAFED Crest')} width={48} height={52} className="object-contain" />
          </div>
          <h1 className="text-xl font-black text-[#162A63] font-heading">{tr('Update Your Password')}</h1>
          <p className="text-xs text-slate-500">
            {tr('Account security rotation for')}{' '}<strong>{userName}</strong>{tr('. Choose a private 12+ character password.')}
          </p>
        </div>

        {done ? (
          <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <p className="text-xs font-bold text-slate-900">{tr('Password Updated — Redirecting to Workspace...')}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{tr(errorMsg)}</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">{tr('Current Password')}</label>
              <input
                aria-label={tr('Current Password')}
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">{tr('New Password (Min 12 chars)')}</label>
              <input
                aria-label={tr('New Password (Min 12 chars)')}
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">{tr('Confirm New Password')}</label>
              <input
                aria-label={tr('Confirm New Password')}
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#162A63] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              <span>{submitting ? tr('Saving...') : tr('Save Password & Continue')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
