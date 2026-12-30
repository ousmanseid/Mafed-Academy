'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from '@/components/ui/link';
import { useRouter } from 'next/navigation';
import { isValidEthiopianPhone, ETHIOPIAN_PHONE_FORMAT_MESSAGE } from '@mafed/shared';
import { PhoneInput } from '@/components/ui/phone-input';
import { ShieldCheck, Lock, KeyRound, Mail, User, AlertCircle, CheckCircle2, ArrowRight, Loader2 } from 'lucide-react';

export default function InitialBootstrapSetupPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [locked, setLocked] = useState(false);
  const [tokenConfigured, setTokenConfigured] = useState(false);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [bootstrapToken, setBootstrapToken] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/auth/bootstrap', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setLocked(Boolean(data.bootstrapLocked));
        setTokenConfigured(Boolean(data.bootstrapTokenConfigured));
      })
      .catch(() => {
        if (active) setErrorMsg('Could not verify bootstrap state with API server.');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 12) {
      setErrorMsg('Password must be at least 12 characters with uppercase, lowercase, digit, and special character.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Password confirmation does not match.');
      return;
    }
    if (phone && !isValidEthiopianPhone(phone)) {
      setErrorMsg(ETHIOPIAN_PHONE_FORMAT_MESSAGE);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/auth/bootstrap', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fullName,
          username,
          email,
          phone: phone || undefined,
          password,
          confirmPassword,
          bootstrapToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || data.error?.message || data.error || 'Bootstrap initialization failed.');
        if (res.status === 403 && data.subCode === 'BOOTSTRAP_PERMANENTLY_DISABLED') {
          setLocked(true);
        }
        return;
      }
      setCompleted(true);
    } catch {
      setErrorMsg('Failed to reach authentication API.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#162A63] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white rounded-[32px] shadow-2xl p-8 sm:p-10 space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center mb-3">
            <Image src="/images/mafed-crest.png" alt="MAFED Academy Crest" width={52} height={56} className="object-contain" />
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-[#162A63] text-[11px] font-bold border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>One-Time System Initialization</span>
          </span>
          <h1 className="text-2xl font-black text-[#162A63] mt-2 font-heading">
            Provision Primary Super Administrator
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            This setup initializes the primary Super Admin account and permanently disables itself afterwards.
          </p>
        </div>

        {checking && (
          <div className="py-10 flex flex-col items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-[#162A63]" />
            <span>Verifying database initialization state...</span>
          </div>
        )}

        {!checking && locked && !completed && (
          <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-3 text-center">
            <Lock className="w-7 h-7 text-amber-700 mx-auto" />
            <h2 className="text-sm font-bold text-slate-900">Initialization Permanently Locked</h2>
            <p className="text-xs text-slate-600">
              A primary Super Administrator already exists in PostgreSQL. Self-registration and web bootstrap are permanently disabled.
            </p>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#162A63] text-white text-xs font-bold"
            >
              <span>Proceed to Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {!checking && !locked && completed && (
          <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-4 text-center">
            <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
            <h2 className="text-base font-bold text-slate-900">Primary Super Administrator Created</h2>
            <p className="text-xs text-slate-600">
              Account <strong>{username}</strong> is stored in PostgreSQL with Argon2id hashing and bootstrap is now permanently locked.
            </p>
            <button
              onClick={() => router.push('/login')}
              className="w-full py-3 rounded-xl bg-[#162A63] text-white text-xs font-bold cursor-pointer"
            >
              Sign In to Super Admin Console
            </button>
          </div>
        )}

        {!checking && !locked && !completed && (
          <form onSubmit={handleBootstrap} className="space-y-4">
            {!tokenConfigured && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-bold">Setup Token Not Configured in Web Environment</p>
                <p>
                  Set <code className="font-mono">BOOTSTRAP_ADMIN_TOKEN</code> (min 16 characters) in the API environment or run the protected CLI command:{' '}
                  <code className="font-mono">pnpm --filter @mafed/api run bootstrap:admin</code>.
                </p>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Full Name *</label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    aria-label="Full Name"
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Administrator full name"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Username *</label>
                <input
                  aria-label="Username"
                  required
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. root.admin"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Official Email *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    aria-label="Official Email"
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@mafed.edu.et"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Phone</label>
                <PhoneInput size="sm" value={phone} onChange={setPhone} />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Bootstrap Setup Token *</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  aria-label="Bootstrap Setup Token"
                  required
                  type="password"
                  value={bootstrapToken}
                  onChange={(e) => setBootstrapToken(e.target.value)}
                  placeholder="Enter BOOTSTRAP_ADMIN_TOKEN"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Strong Password (12+ chars) *</label>
                <input
                  aria-label="Strong Password (12+ chars)"
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 12 chars mixed"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Confirm Password *</label>
                <input
                  aria-label="Confirm Password"
                  required
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !tokenConfigured}
              className="w-full py-3 rounded-xl bg-[#162A63] hover:bg-[#122359] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{submitting ? 'Provisioning Root Administrator...' : 'Initialize Primary Super Admin'}</span>
            </button>

            <div className="text-center pt-1">
              <Link href="/login" className="text-xs font-semibold text-slate-500 hover:text-[#162A63]">
                Back to Sign In
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
