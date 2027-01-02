'use client';

import { useT } from '@/lib/i18n';
import { LanguageSwitch } from '@/components/layout/language-switch';
import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from '@/components/ui/link';
import { prefetchPageReads } from '@/lib/shared-role-store';
import { useRouter } from 'next/navigation';
import { clearAuthMeCache, fetchAuthMe, mayBeSignedIn, primeAuthMeCache } from '@/lib/auth-me';
import { performClientLogoutCleanup } from '@/lib/logout-cleanup';
import {
  Lock,
  User,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  ArrowRight,
  KeyRound,
  CheckCircle2,
} from 'lucide-react';

export default function PortalLoginPage() {
  const tr = useT();
  const router = useRouter();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const [showRecoveryInfo, setShowRecoveryInfo] = useState(false);
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [recoverySending, setRecoverySending] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [isActivated, setIsActivated] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const paramUser = params.get('username');
      if (paramUser) {
        setUsername(paramUser);
      }
      if (params.get('activated') === 'true') {
        setIsActivated(true);
      }
    }

    fetch('/api/v1/auth/bootstrap', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.bootstrapRequired) {
          setBootstrapRequired(true);
        }
      })
      .catch(() => {});

    // Only a browser that signed in before can already have a session: no request (and no error) for the others.
    if (!mayBeSignedIn()) return;
    fetchAuthMe()
      .then((res) => (res.ok ? res.data : null))
      .then((data) => {
        if (data?.user?.mustChangePassword) {
          router.replace('/change-password');
        } else if (data?.user?.dashboardUrl) {
          router.replace(data.user.dashboardUrl);
        }
      })
      .catch(() => {});
  }, [router]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!username.trim() || !password) {
      setErrorMessage(tr('Please enter both your username and password.'));
      return;
    }

    setIsLoading(true);
    try {
      performClientLogoutCleanup();
      const response = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          identifier: username.trim(),
          password,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.user) {
        const serverMsg =
          typeof data?.message === 'string'
            ? data.message
            : typeof data?.error?.message === 'string'
              ? data.error.message
              : typeof data?.error === 'string'
                ? data.error
                : 'Invalid username or password. Please verify your credentials and try again.';
        setErrorMessage(serverMsg);
        return;
      }

      const displayName = data.user.name || data.user.username;
      const parts = displayName.trim().split(/\s+/);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : displayName.substring(0, 2).toUpperCase();

      if (data.user?.actorCode) {
        primeAuthMeCache(data.user);
      } else {
        clearAuthMeCache();
      }
      localStorage.setItem(
        'mafed_user_session',
        JSON.stringify({
          id: data.user.id,
          username: data.user.username,
          name: displayName,
          email: data.user.email || '',
          actorCode: data.user.actorCode,
          roleTitle: data.user.roleTitle,
          avatarInitials: initials,
          dashboardUrl: data.user.dashboardUrl,
          roles: Array.isArray(data.user.roles) ? data.user.roles : [data.user.actorCode],
          appointments: Array.isArray(data.user.appointments) ? data.user.appointments : [],
        }),
      );

      if (data.mustChangePassword || data.user.mustChangePassword) {
        router.push('/change-password');
        return;
      }

      // The dashboard's data is requested while its page is being opened, not after.
      if (data.user.dashboardUrl) prefetchPageReads(data.user.dashboardUrl);
      router.push(data.user.dashboardUrl || '/dashboard');
    } catch {
      setErrorMessage(tr('We could not reach the sign-in service. Please check your connection and try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1843] flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 15%, rgba(84, 5, 24, 0.55) 0%, transparent 45%), radial-gradient(circle at 82% 85%, rgba(223, 180, 120, 0.14) 0%, transparent 45%)',
        }}
      />
      <LanguageSwitch dark className="relative z-10 mb-4" />
      <div className="w-full max-w-md mb-4 flex justify-between items-center gap-3 text-white/85 text-xs relative z-10">
        <Link href="/" className="hover:text-white font-semibold flex items-center gap-1.5">
          <span>{tr('← Back to Home')}</span>
        </Link>
        <Link href="/admissions/status" className="hover:text-white font-semibold">
          {tr('Track Application →')}
        </Link>
      </div>

      <div className="w-full max-w-md bg-white rounded-[28px] sm:rounded-[32px] shadow-2xl p-5 min-[360px]:p-7 sm:p-10 border border-white/20 border-t-4 border-t-[#540518] relative z-10">
        <div className="flex justify-center mb-3">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-b from-white to-[#F3F5F9] p-2 shadow-md border border-[#D4DCF0] flex items-center justify-center">
            <Image
              src="/images/mafed-crest.png"
              alt={tr('MAFED Academy Official Logo')}
              width={80}
              height={88}
              className="object-contain"
              priority
            />
          </div>
        </div>

        <div className="text-center mb-7">
          <h1 className="text-2xl sm:text-3xl font-black text-[#0B1843] tracking-tight font-heading">
            {tr('MAFED ACADEMY')}
          </h1>
          <div aria-hidden="true" className="mx-auto mt-2.5 h-[3px] w-12 rounded-full bg-gradient-to-r from-[#B07D4F] to-[#DFB478]" />
          <p className="text-sm text-slate-500 mt-3">
            {tr('Welcome back. Please sign in to continue.')}
          </p>
        </div>

        {isActivated && (
          <div className="mb-5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5 shadow-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
            <div>
              <p className="font-bold text-emerald-900">{tr('Account Activated Successfully')}</p>
              <p className="mt-0.5 leading-relaxed text-emerald-800">
                {tr('Your new password has been established. Please sign in with your credentials.')}
              </p>
            </div>
          </div>
        )}

        {bootstrapRequired && (
          <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
            <div className="font-bold flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-amber-700" />
              <span>{tr('First-Time Setup Needed')}</span>
            </div>
            <p className="leading-relaxed">
              {tr('No Super Administrator account has been created yet. Please complete the one-time setup before anyone signs in.')}
            </p>
            <Link
              href="/setup"
              className="inline-flex items-center gap-1 font-bold text-[#162A63] hover:underline"
            >
              <span>{tr('Go to Setup')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {errorMessage && (
          <div className="mb-5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5 shadow-xs">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
            <div>
              <p className="font-bold text-red-900">{tr('Sign-in failed')}</p>
              <p className="mt-0.5 leading-relaxed">{tr(errorMessage)}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSignIn} className="space-y-4">
          <div>
            <label htmlFor="login-name" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 ml-1">
              {tr('Username or Email')}
            </label>
            <div className="relative">
              <User className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 stroke-[2] pointer-events-none" />
              <input
                id="login-name"
                type="text"
                autoCapitalize="none"
                required
                autoFocus={!username}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={tr('Enter your username or email')}
                className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-white border border-slate-200 shadow-[0_2px_12px_rgba(0,0,0,0.04)] text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#162A63]/30 focus:border-[#162A63] transition-all font-medium"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5 ml-1">
              <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                {tr('Password')}
              </label>
              <button
                type="button"
                onClick={() => setShowRecoveryInfo((prev) => !prev)}
                className="text-xs font-semibold text-slate-500 hover:text-[#162A63] transition-colors cursor-pointer"
              >
                {tr('Forgot Password?')}
              </button>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 stroke-[2] pointer-events-none" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoFocus={Boolean(username)}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tr('Enter your password')}
                className="w-full pl-11 pr-11 py-3.5 rounded-2xl bg-white border border-slate-200 shadow-[0_2px_12px_rgba(0,0,0,0.04)] text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#162A63]/30 focus:border-[#162A63] transition-all font-medium"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 transition-colors p-1"
                aria-label={showPassword ? tr('Hide password') : tr('Show password')}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {showRecoveryInfo && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2.5 animate-in fade-in duration-200">
              <p className="font-bold text-slate-900">{tr('Reset your password')}</p>
              <p className="leading-relaxed text-slate-600">
                {tr('Enter your username or registered email address and we will email you a link to reset your password.')}
              </p>
              {recoveryMessage && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                  {tr(recoveryMessage)}
                </div>
              )}
              {recoveryError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-medium">
                  {tr(recoveryError)}
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={recoveryIdentifier}
                  onChange={(e) => setRecoveryIdentifier(e.target.value)}
                  placeholder={tr('Username or registered email')}
                  className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#162A63]/30"
                />
                <button
                  type="button"
                  disabled={recoverySending}
                  onClick={async () => {
                    const id = (recoveryIdentifier || username).trim();
                    if (!id || id.length < 3) {
                      setRecoveryError(tr('Please enter your username or email address.'));
                      return;
                    }
                    setRecoverySending(true);
                    setRecoveryError(null);
                    setRecoveryMessage(null);
                    try {
                      const res = await fetch('/api/v1/auth/forgot-password', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ identifier: id }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok) {
                        setRecoveryError(tr(data?.message) || tr(data?.error?.message) || tr('Unable to process recovery request.'));
                      } else {
                        setRecoveryMessage(
                          tr(data?.message) ||
                            tr('If an active institutional account matches that identifier, password reset instructions have been sent.'),
                        );
                      }
                    } catch {
                      setRecoveryError(tr('Network error requesting password recovery.'));
                    } finally {
                      setRecoverySending(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#0B1843] hover:bg-[#162A63] text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {recoverySending ? tr('Sending...') : tr('Send Reset Link')}
                </button>
              </div>
              <Link href="/activate?sms=1" className="inline-block font-semibold text-[#162A63] underline">
                {tr('Reset it with an SMS code instead')}
              </Link>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded text-[#162A63] focus:ring-[#162A63] border-slate-300 accent-[#162A63]"
              />
              <span>{tr('Keep me signed in')}</span>
            </label>
            <Link href="/activate?sms=1" className="text-xs font-semibold text-slate-500 hover:text-[#162A63]">
              {tr('Activate with an SMS code')}
            </Link>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-4 rounded-2xl bg-[#0B1843] hover:bg-[#07102E] text-white font-bold text-sm shadow-md hover:shadow-lg transition-all active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed group"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>{tr('Signing in...')}</span>
                </>
              ) : (
                <>
                  <span>{tr('Login')}</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
