'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ShieldCheck, Lock, Eye, EyeOff, CheckCircle2, AlertCircle, UserCheck, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface TokenValidationData {
  valid: boolean;
  purpose: 'Activation' | 'Recovery';
  username: string;
  email: string;
  fullName: string;
  actorCode?: string | null;
  roleTitle?: string | null;
  expiresAt?: string;
  reason?: string;
}

function AccountActivationContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');
  const mode = searchParams.get('mode');

  const [isLoading, setIsLoading] = useState(true);
  const [tokenData, setTokenData] = useState<TokenValidationData | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (!token) {
      setTokenError('No activation token was provided in the link.');
      setIsLoading(false);
      return;
    }

    fetch(`/api/v1/auth/activate?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: TokenValidationData) => {
        if (data?.valid) {
          setTokenData(data);
        } else {
          setTokenError(data?.reason || 'Activation or recovery link is invalid or expired.');
        }
      })
      .catch(() => setTokenError('Failed to verify activation token with backend API.'))
      .finally(() => setIsLoading(false));
  }, [token]);

  const isResetFlow = mode === 'reset' || tokenData?.purpose === 'Recovery';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (password.length < 12) {
      setFormError('Password must be at least 12 characters with uppercase, lowercase, digit, and special character.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = isResetFlow ? '/api/v1/auth/reset-password' : '/api/v1/auth/activate';
      const payload = isResetFlow
        ? { token, newPassword: password, confirmPassword }
        : { token, password, confirmPassword };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || data.error || 'Could not complete password setup.');
        return;
      }
      setIsSuccess(true);
    } catch {
      setFormError('Network error communicating with authentication service.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-stitch-surface flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-stitch-primary text-white flex items-center justify-center mx-auto shadow-md">
            <Lock className="w-6 h-6 text-stitch-gold" />
          </div>
          <h1 className="text-2xl font-serif font-black text-stitch-primary">MAFED Academy</h1>
          <p className="text-xs text-slate-500">
            {isResetFlow ? 'Password Recovery Verification' : 'Institutional Account Activation'}
          </p>
        </div>

        {isLoading && (
          <Card className="p-8 bg-white border-stitch-border text-center space-y-3 shadow-lg rounded-3xl">
            <div className="w-8 h-8 border-2 border-stitch-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs font-semibold text-slate-600">Verifying one-time token...</p>
          </Card>
        )}

        {!isLoading && tokenError && (
          <Card className="p-8 bg-white border-rose-200 text-center space-y-4 shadow-xl rounded-3xl">
            <AlertCircle className="w-10 h-10 text-rose-600 mx-auto" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Link Expired or Invalid</h2>
              <p className="text-xs text-slate-600 mt-2">{tokenError}</p>
            </div>
            <Link
              href="/login"
              className="inline-block w-full py-2.5 px-4 bg-stitch-primary text-white text-xs font-bold rounded-xl"
            >
              Return to Portal Login
            </Link>
          </Card>
        )}

        {!isLoading && !tokenError && isSuccess && (
          <Card className="p-8 bg-white border-emerald-200 text-center space-y-5 shadow-xl rounded-3xl">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <div>
              <h2 className="text-xl font-serif font-black text-slate-900">
                {isResetFlow ? 'Password Reset Complete' : `Welcome, ${tokenData?.fullName}`}
              </h2>
              <p className="text-xs text-slate-600 mt-2">
                Your personal password is stored using Argon2id hashing. Sign in with username{' '}
                <strong className="font-mono">{tokenData?.username}</strong>.
              </p>
            </div>
            <Button
              onClick={() => router.push('/login')}
              className="w-full py-3 bg-stitch-primary text-white font-bold text-xs rounded-xl cursor-pointer"
            >
              Sign In to Workspace
            </Button>
          </Card>
        )}

        {!isLoading && !tokenError && !isSuccess && tokenData && (
          <Card className="p-8 bg-white border-stitch-border shadow-2xl rounded-3xl space-y-6">
            <div className="space-y-1 text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-stitch-gold/20 text-stitch-gold-700">
                <Sparkles className="w-3 h-3 text-stitch-gold" />
                <span>Identity Verified</span>
              </span>
              <h2 className="text-xl font-serif font-black text-slate-900 mt-2">
                {isResetFlow ? 'Set New Account Password' : 'Create Your Account Password'}
              </h2>
            </div>

            <div className="bg-stitch-surface p-4 rounded-2xl border border-stitch-border space-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <UserCheck className="w-4 h-4 text-stitch-primary" />
                <span>{tokenData.fullName}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-200/60 font-mono">
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-sans">Username:</span>
                  <span className="font-bold text-stitch-primary">{tokenData.username}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-sans">Role:</span>
                  <span className="font-bold text-slate-800">{tokenData.roleTitle || tokenData.actorCode || 'User'}</span>
                </div>
              </div>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  New Password (Min 12 characters)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 12 chars (upper, lower, number, symbol)"
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Confirm Password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-stitch-primary text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-stitch-gold" />
                <span>{isSubmitting ? 'Saving...' : isResetFlow ? 'Update Password' : 'Activate Account & Save Password'}</span>
              </Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function AccountActivationPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-stitch-surface" />}>
      <AccountActivationContent />
    </Suspense>
  );
}
