'use client';

import { useT } from '@/lib/i18n';
import { LanguageSwitch } from '@/components/layout/language-switch';
import { getActorDisplayName } from '@mafed/shared';
import React, { useEffect, useState, useMemo, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from '@/components/ui/link';
import {
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  Check,
  X,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SmsCodeForm } from '@/components/auth/sms-code-form';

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

function extractErrorMessage(data: any, fallback = 'Could not complete password setup.'): string {
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  if (typeof data.message === 'string' && data.message.trim()) return data.message;
  if (data.error) {
    if (typeof data.error === 'string' && data.error.trim()) return data.error;
    if (typeof data.error.message === 'string' && data.error.message.trim()) return data.error.message;
    if (Array.isArray(data.error.details) && data.error.details.length > 0) {
      const first = data.error.details[0];
      if (typeof first?.message === 'string') return first.message;
      if (typeof first?.issue === 'string') return first.issue;
    }
  }
  return fallback;
}

function AccountActivationContent() {
  const tr = useT();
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
  // Expired or replaced activation link: its owner can ask for a fresh one (sent to the account's address).
  const [canRequestNew, setCanRequestNew] = useState(false);
  const [renewState, setRenewState] = useState<{ busy: boolean; message: string | null; error: string | null }>({
    busy: false,
    message: null,
    error: null,
  });
  const requestNewLink = async () => {
    setRenewState({ busy: true, message: null, error: null });
    try {
      const res = await fetch('/api/v1/auth/activate/request-new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const body = await res.json().catch(() => ({}));
      const data = body?.data ?? body;
      if (!res.ok || data?.sent === false) {
        throw new Error(body?.error?.message || data?.message || 'A new link could not be sent.');
      }
      setRenewState({
        busy: false,
        message: tr('A new activation link email was accepted by the mail server for {0}. It is valid for 72 hours. Check your inbox and spam folder.', [data?.toEmailMasked ?? tr('your email address')]),
        error: null,
      });
      setCanRequestNew(false);
    } catch (err) {
      setRenewState({ busy: false, message: null, error: (err as Error).message });
    }
  };

  // Live password complexity evaluations
  const checks = useMemo(() => {
    return {
      minLen: password.length >= 12,
      hasUpper: /[A-Z]/.test(password),
      hasLower: /[a-z]/.test(password),
      hasDigit: /\d/.test(password),
      hasSpecial: /[^A-Za-z0-9]/.test(password),
      matches: password.length > 0 && password === confirmPassword,
    };
  }, [password, confirmPassword]);

  const allChecksMet =
    checks.minLen &&
    checks.hasUpper &&
    checks.hasLower &&
    checks.hasDigit &&
    checks.hasSpecial &&
    checks.matches;

  useEffect(() => {
    if (!token) {
      setTokenError(tr('No activation or recovery token was provided in the link.'));
      setIsLoading(false);
      return;
    }

    fetch(`/api/v1/auth/activate?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.valid) {
          setTokenData(data);
        } else {
          setCanRequestNew(Boolean((data?.data ?? data)?.canRequestNew));
          setTokenError(extractErrorMessage(data, 'Activation or recovery link is invalid or has expired.'));
        }
      })
      .catch(() => setTokenError('Failed to verify activation token with backend service. Please check your connection.'))
      .finally(() => setIsLoading(false));
  }, [token]);

  const isResetFlow = mode === 'reset' || tokenData?.purpose === 'Recovery';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!checks.minLen) {
      setFormError(tr('Password must be at least 12 characters.'));
      return;
    }
    if (!checks.hasUpper || !checks.hasLower || !checks.hasDigit || !checks.hasSpecial) {
      setFormError(tr('Password must contain at least one uppercase letter, lowercase letter, number, and special character.'));
      return;
    }
    if (password !== confirmPassword) {
      setFormError(tr('Passwords do not match.'));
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

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        setFormError(extractErrorMessage(data, 'Could not complete password setup. Please try again.'));
        return;
      }

      setIsSuccess(true);
    } catch {
      setFormError(tr('Network communication error with authentication service.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F5F9] flex flex-col justify-center items-center p-4 sm:p-6 font-sans">
      <LanguageSwitch className="mb-4" />
      <div className="w-full max-w-md space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-[#162A63] text-white flex items-center justify-center mx-auto shadow-md">
            <Lock className="w-7 h-7 text-[#C5A572]" />
          </div>
          <h1 className="text-2xl font-serif font-black text-[#162A63] tracking-tight">{tr('MAFED Academy')}</h1>
          <p className="text-xs text-slate-500 font-medium">
            {isResetFlow ? tr('Secure Password Recovery Verification') : tr('Institutional Actor Account Activation')}
          </p>
        </div>

        {/* Loading state */}
        {isLoading && (
          <Card className="p-8 bg-white border border-slate-200/80 text-center space-y-3 shadow-lg rounded-3xl">
            <RefreshCw className="w-8 h-8 text-[#162A63] animate-spin mx-auto" />
            <p className="text-xs font-semibold text-slate-600">{tr('Verifying one-time security token with database...')}</p>
          </Card>
        )}

        {/* Invalid or Expired Token State */}
        {!isLoading && tokenError && (
          <Card className="p-8 bg-white border border-rose-200 text-center space-y-5 shadow-xl rounded-3xl">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">{tr('Activation Link Invalid or Expired')}</h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-xs mx-auto">{tr(tokenError)}</p>
            </div>
            <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
              {renewState.message && (
                <p role="status" className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  {tr(renewState.message)}
                </p>
              )}
              {renewState.error && (
                <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                  {tr(renewState.error)}
                </p>
              )}
              {canRequestNew && (
                <button
                  type="button"
                  onClick={() => void requestNewLink()}
                  disabled={renewState.busy}
                  className="w-full py-3 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-colors"
                >
                  {renewState.busy ? tr('Sending…') : tr('Email me a new activation link')}
                </button>
              )}
              <Link
                href="/login"
                className="w-full py-3 bg-[#162A63] hover:bg-[#122359] text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                <span>{tr('Return to Portal Login')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </Card>
        )}

        {/* Activation Success State */}
        {!isLoading && !tokenError && isSuccess && (
          <Card className="p-8 bg-white border border-emerald-200 text-center space-y-6 shadow-xl rounded-3xl animate-in fade-in duration-300">
            <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800">
                <Check className="w-3 h-3 text-emerald-600" />
                <span>{tr('Account Activated & Verified')}</span>
              </span>
              <h2 className="text-xl font-serif font-black text-slate-900">
                {isResetFlow ? tr('Password Reset Complete') : tr('Welcome, {0}', [tokenData?.fullName])}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-sm mx-auto">
                {tr('Your new password has been hashed with Argon2id and committed to the database. You may now sign in using username')}{' '}
                <strong className="font-mono text-[#162A63] bg-slate-100 px-1.5 py-0.5 rounded text-xs">{tokenData?.username}</strong>.
              </p>
            </div>

            <Button
              onClick={() => {
                const target = tokenData?.username
                  ? `/login?activated=true&username=${encodeURIComponent(tokenData.username)}`
                  : '/login?activated=true';
                router.push(target);
              }}
              className="w-full py-3.5 bg-[#162A63] hover:bg-[#122359] text-white font-bold text-xs rounded-xl shadow-md transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{tr('Sign In to Workspace')}</span>
              <ArrowRight className="w-4 h-4 text-[#C5A572]" />
            </Button>
          </Card>
        )}

        {/* Form State */}
        {!isLoading && !tokenError && !isSuccess && tokenData && (
          <Card className="p-8 bg-white border border-slate-200/80 shadow-2xl rounded-3xl space-y-6">
            <div className="space-y-1 text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0]">
                <ShieldCheck className="w-3 h-3 text-[#540518]" />
                <span>{tr('Identity Verified')}</span>
              </span>
              <h2 className="text-xl font-serif font-black text-slate-900 mt-2">
                {isResetFlow ? tr('Set New Account Password') : tr('Create Your Account Password')}
              </h2>
              <p className="text-xs text-slate-500">
                {tr('Establish your private credentials to access your authorized workspace.')}
              </p>
            </div>

            {/* Actor identity verification summary card */}
            <div className="bg-[#F3F5F9] p-4 rounded-2xl border border-slate-200/60 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <UserCheck className="w-4 h-4 text-[#162A63]" />
                <span>{tokenData.fullName}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 pt-2 border-t border-slate-200/60 font-mono">
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-sans font-bold">{tr('Username:')}</span>
                  <span className="font-bold text-[#162A63]">{tokenData.username}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-sans font-bold">{tr('Role:')}</span>
                  <span className="font-bold text-slate-800">{tokenData.roleTitle || (tokenData.actorCode ? tr(getActorDisplayName(tokenData.actorCode, 'Staff')) : tr('Staff'))}</span>
                </div>
              </div>
            </div>

            {formError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span className="leading-snug">{tr(formError)}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {tr('New Password')}{' '}<span className="text-slate-500 font-normal">{tr('(Min 12 characters)')}</span>
                </label>
                <div className="relative">
                  <input
                    aria-label={tr('New Password (Min 12 characters)')}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr('Enter strong password')}
                    required
                    autoFocus
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs pr-10 focus:outline-none focus:ring-2 focus:ring-[#162A63]/30 focus:border-[#162A63] transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">{tr('Confirm Password')}</label>
                <input
                  aria-label={tr('Confirm Password')}
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={tr('Re-enter password')}
                  required
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#162A63]/30 focus:border-[#162A63] transition-all"
                />
              </div>

              {/* Live Password Policy Checklist */}
              <div className="p-3 bg-slate-50/80 rounded-xl border border-slate-200/50 space-y-1.5 text-[11px]">
                <p className="font-bold text-slate-600 text-[10px] uppercase tracking-wider mb-1">
                  {tr('Institutional Security Policy:')}
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-slate-600">
                  <span className={`flex items-center gap-1.5 ${checks.minLen ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
                    {checks.minLen ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3 text-slate-300" />}
                    {tr('12+ characters')}
                  </span>
                  <span className={`flex items-center gap-1.5 ${checks.hasUpper ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
                    {checks.hasUpper ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3 text-slate-300" />}
                    {tr('Uppercase letter')}
                  </span>
                  <span className={`flex items-center gap-1.5 ${checks.hasLower ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
                    {checks.hasLower ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3 text-slate-300" />}
                    {tr('Lowercase letter')}
                  </span>
                  <span className={`flex items-center gap-1.5 ${checks.hasDigit ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
                    {checks.hasDigit ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3 text-slate-300" />}
                    {tr('Numerical digit')}
                  </span>
                  <span className={`flex items-center gap-1.5 ${checks.hasSpecial ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
                    {checks.hasSpecial ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3 text-slate-300" />}
                    {tr('Special symbol')}
                  </span>
                  <span className={`flex items-center gap-1.5 ${checks.matches ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
                    {checks.matches ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3 text-slate-300" />}
                    {tr('Passwords match')}
                  </span>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting || !allChecksMet}
                className="w-full py-3.5 bg-[#162A63] hover:bg-[#122359] disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md mt-2"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-[#C5A572]" />
                    <span>{tr('Committing to Database...')}</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 text-[#C5A572]" />
                    <span>{isResetFlow ? tr('Update Password') : tr('Activate Account & Set Password')}</span>
                  </>
                )}
              </Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}

function ActivationOrSmsCode() {
  const params = useSearchParams();
  return !params.get('token') && params.get('sms') ? <SmsCodeForm /> : <AccountActivationContent />;
}

export default function AccountActivationPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F3F5F9]" />}>
      <ActivationOrSmsCode />
    </Suspense>
  );
}
